package expo.modules.siteblocker

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.VpnService
import android.os.ParcelFileDescriptor
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import android.system.StructPollfd
import android.util.Log
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * A local VPN that carries nothing but DNS lookups.
 *
 * Android sends the phone's DNS lookups to a made-up server address inside this VPN.
 * For a blocked website the service answers "no such domain", so the site can't open.
 * Every other lookup is passed to a real DNS server and its answer handed back unchanged.
 * All other internet traffic stays outside the VPN, and nothing is logged except the
 * per-day count of blocked lookups for each blocked site.
 */
class BlockerVpnService : VpnService() {
  companion object {
    private const val TAG = "SiteBlockerVpn"
    const val ACTION_START = "expo.modules.siteblocker.START"
    const val ACTION_STOP = "expo.modules.siteblocker.STOP"

    // Private addresses used only inside the tunnel.
    private const val VPN_ADDRESS4 = "10.111.222.1"
    private const val VPN_DNS4 = "10.111.222.2"
    private const val VPN_ADDRESS6 = "fd00:7265:6d69:6e64::1"
    private const val VPN_DNS6 = "fd00:7265:6d69:6e64::2"

    private val FALLBACK_DNS = listOf("1.1.1.1", "8.8.8.8")
    private const val UPSTREAM_TIMEOUT_MS = 5_000

    @Volatile
    var running: Boolean = false
      private set

    fun start(context: Context) {
      val intent = Intent(context, BlockerVpnService::class.java).setAction(ACTION_START)
      context.startService(intent)
    }

    fun stop(context: Context) {
      val intent = Intent(context, BlockerVpnService::class.java).setAction(ACTION_STOP)
      context.startService(intent)
    }
  }

  private var tunnel: ParcelFileDescriptor? = null
  private var reader: Thread? = null
  private var workers: ExecutorService? = null
  private var upstream: List<InetAddress> = emptyList()
  private val writeLock = Any()

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    BlockerStore.load(this)
    if (intent?.action == ACTION_STOP) {
      shutdown()
      stopSelf()
      return START_NOT_STICKY
    }
    // ACTION_START from the app, or Android's own start when "Always-on VPN" is set.
    if (intent?.action != ACTION_START && !BlockerStore.isWanted(this)) {
      stopSelf()
      return START_NOT_STICKY
    }
    if (tunnel == null) {
      try {
        establish()
      } catch (e: Exception) {
        Log.e(TAG, "Could not start the blocker", e)
        shutdown()
        stopSelf()
        return START_NOT_STICKY
      }
    }
    return START_STICKY
  }

  override fun onRevoke() {
    // Another VPN took over, or the user turned it off in Android settings.
    BlockerStore.setWanted(this, false)
    shutdown()
    super.onRevoke()
  }

  override fun onDestroy() {
    shutdown()
    super.onDestroy()
  }

  private fun findUpstreamDns(): List<InetAddress> {
    val found = ArrayList<InetAddress>()
    try {
      val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      val network = cm.activeNetwork
      val caps = network?.let { cm.getNetworkCapabilities(it) }
      val isVpn = caps?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN) == true
      if (network != null && !isVpn) {
        cm.getLinkProperties(network)?.dnsServers?.forEach { addr ->
          if (addr is Inet4Address && addr.hostAddress != VPN_DNS4) found.add(addr)
        }
      }
    } catch (e: Exception) {
      Log.w(TAG, "Could not read the network's DNS servers", e)
    }
    for (ip in FALLBACK_DNS) found.add(InetAddress.getByName(ip))
    return found.distinct()
  }

  private fun establish() {
    upstream = findUpstreamDns()
    val builder = Builder()
      .setSession("Daily Routine site blocker")
      .addAddress(VPN_ADDRESS4, 32)
      .addDnsServer(VPN_DNS4)
      .addRoute(VPN_DNS4, 32)
      .setBlocking(true)
    try {
      builder.addAddress(VPN_ADDRESS6, 128)
      builder.addDnsServer(VPN_DNS6)
      builder.addRoute(VPN_DNS6, 128)
    } catch (e: Exception) {
      Log.w(TAG, "IPv6 not available for the tunnel", e)
    }
    // Our own forwarding sockets must not loop back into the tunnel.
    try {
      builder.addDisallowedApplication(packageName)
    } catch (e: Exception) {
      Log.w(TAG, "Could not exclude this app from the tunnel", e)
    }
    val fd = builder.establish() ?: throw IOException("VPN permission is missing")
    tunnel = fd
    workers = Executors.newFixedThreadPool(6)
    running = true
    reader = Thread({ readLoop(fd) }, "SiteBlockerReader").also { it.start() }
  }

  private fun readLoop(fd: ParcelFileDescriptor) {
    val input = FileInputStream(fd.fileDescriptor)
    val output = FileOutputStream(fd.fileDescriptor)
    val buffer = ByteArray(32767)
    val poll = StructPollfd()
    poll.fd = fd.fileDescriptor
    poll.events = OsConstants.POLLIN.toShort()
    try {
      while (running && !Thread.currentThread().isInterrupted) {
        // Wait up to a second for a lookup, so stopping never hangs on a blocked read.
        poll.revents = 0
        val ready = try {
          Os.poll(arrayOf(poll), 1000)
        } catch (e: ErrnoException) {
          if (e.errno == OsConstants.EINTR) 0 else throw IOException(e)
        }
        if (ready <= 0) continue
        val length = input.read(buffer)
        if (length < 0) break
        if (length == 0) continue
        val packet = DnsPacket.parseUdp(buffer, length) ?: continue
        if (packet.dstPort != 53) continue
        val question = DnsPacket.parseQuestion(packet.payload) ?: continue
        val blockedBy = BlockRules.blockingDomainFor(question.name, BlockerStore.config)
        if (blockedBy != null) {
          write(output, DnsPacket.wrapResponse(packet, DnsPacket.blockedResponse(packet.payload, question)))
          BlockerStore.recordBlocked(this, blockedBy)
        } else {
          workers?.execute { forward(output, packet, question) }
        }
      }
    } catch (e: IOException) {
      // The tunnel was closed: normal when stopping.
    } catch (e: Exception) {
      Log.e(TAG, "Blocker stopped unexpectedly", e)
    }
  }

  private fun forward(output: FileOutputStream, packet: UdpPacket, question: DnsQuestion) {
    var answer: ByteArray? = null
    for (server in upstream) {
      try {
        DatagramSocket().use { socket ->
          protect(socket)
          socket.soTimeout = UPSTREAM_TIMEOUT_MS
          socket.send(DatagramPacket(packet.payload, packet.payload.size, InetSocketAddress(server, 53)))
          val buf = ByteArray(4096)
          val reply = DatagramPacket(buf, buf.size)
          socket.receive(reply)
          answer = buf.copyOf(reply.length)
        }
        if (answer != null) break
      } catch (e: Exception) {
        // try the next server
      }
    }
    val dns = answer ?: DnsPacket.failureResponse(packet.payload, question)
    try {
      write(output, DnsPacket.wrapResponse(packet, dns))
    } catch (e: IOException) {
      // tunnel closed while waiting
    }
  }

  private fun write(output: FileOutputStream, bytes: ByteArray) {
    synchronized(writeLock) { output.write(bytes) }
  }

  private fun shutdown() {
    running = false
    reader?.interrupt()
    reader = null
    workers?.shutdownNow()
    try {
      workers?.awaitTermination(200, TimeUnit.MILLISECONDS)
    } catch (e: InterruptedException) {
      // ignore
    }
    workers = null
    try {
      tunnel?.close()
    } catch (e: IOException) {
      // ignore
    }
    tunnel = null
  }
}
