package expo.modules.siteblocker

/**
 * Minimal IPv4/IPv6 + UDP + DNS handling for the blocker's tunnel.
 * Only DNS lookups ever reach the tunnel, so this is all the packet code the blocker needs.
 * Pure Kotlin (no Android classes), so it can be unit tested on a plain JVM.
 */
class UdpPacket(
  val ipVersion: Int,
  val srcAddr: ByteArray,
  val dstAddr: ByteArray,
  val srcPort: Int,
  val dstPort: Int,
  val payload: ByteArray
)

class DnsQuestion(val name: String, val type: Int, val endOffset: Int)

object DnsPacket {
  private const val PROTO_UDP = 17

  private fun u8(b: ByteArray, i: Int): Int = b[i].toInt() and 0xFF
  private fun u16(b: ByteArray, i: Int): Int = (u8(b, i) shl 8) or u8(b, i + 1)
  private fun put16(b: ByteArray, i: Int, v: Int) {
    b[i] = ((v ushr 8) and 0xFF).toByte()
    b[i + 1] = (v and 0xFF).toByte()
  }

  /** Parse an IP packet read from the tunnel. Returns null for anything that isn't UDP. */
  fun parseUdp(packet: ByteArray, length: Int): UdpPacket? {
    if (length < 20) return null
    val version = u8(packet, 0) ushr 4
    val udpStart: Int
    val src: ByteArray
    val dst: ByteArray
    when (version) {
      4 -> {
        val ihl = (u8(packet, 0) and 0x0F) * 4
        if (ihl < 20 || length < ihl + 8) return null
        if (u8(packet, 9) != PROTO_UDP) return null
        // Ignore fragments; DNS queries are never fragmented in practice.
        val fragment = u16(packet, 6) and 0x3FFF
        if (fragment != 0) return null
        src = packet.copyOfRange(12, 16)
        dst = packet.copyOfRange(16, 20)
        udpStart = ihl
      }
      6 -> {
        if (length < 48) return null
        if (u8(packet, 6) != PROTO_UDP) return null // extension headers are not used for DNS
        src = packet.copyOfRange(8, 24)
        dst = packet.copyOfRange(24, 40)
        udpStart = 40
      }
      else -> return null
    }
    val srcPort = u16(packet, udpStart)
    val dstPort = u16(packet, udpStart + 2)
    val udpLen = u16(packet, udpStart + 4)
    val payloadStart = udpStart + 8
    val payloadEnd = minOf(length, udpStart + udpLen)
    if (udpLen < 8 || payloadEnd <= payloadStart) return null
    return UdpPacket(version, src, dst, srcPort, dstPort, packet.copyOfRange(payloadStart, payloadEnd))
  }

  /** The first question of a DNS query, lower-cased without the trailing dot. */
  fun parseQuestion(dns: ByteArray): DnsQuestion? {
    if (dns.size < 12) return null
    val flags = u16(dns, 2)
    if ((flags and 0x8000) != 0) return null // a response, not a query
    if (u16(dns, 4) < 1) return null
    val name = StringBuilder()
    var i = 12
    var labels = 0
    while (true) {
      if (i >= dns.size) return null
      val len = u8(dns, i)
      if (len == 0) {
        i++
        break
      }
      if ((len and 0xC0) != 0) return null // compression pointers don't appear in queries
      if (i + 1 + len > dns.size || ++labels > 127) return null
      if (name.isNotEmpty()) name.append('.')
      for (k in 1..len) name.append(u8(dns, i + k).toChar())
      i += 1 + len
    }
    if (i + 4 > dns.size) return null
    val type = u16(dns, i)
    return DnsQuestion(name.toString().lowercase(), type, i + 4)
  }

  /** "No such domain" answer to [query], so the browser shows the site as unreachable. */
  fun blockedResponse(query: ByteArray, question: DnsQuestion): ByteArray {
    val out = query.copyOfRange(0, question.endOffset)
    // QR=1, keep opcode and RD; RA=1, RCODE=3 (NXDOMAIN)
    out[2] = ((u8(query, 2) and 0x79) or 0x80).toByte()
    out[3] = (0x80 or 0x03).toByte()
    put16(out, 4, 1) // one question
    put16(out, 6, 0)
    put16(out, 8, 0)
    put16(out, 10, 0)
    return out
  }

  /** "Server failure" answer, used when the real DNS server can't be reached. */
  fun failureResponse(query: ByteArray, question: DnsQuestion): ByteArray {
    val out = blockedResponse(query, question)
    out[3] = (0x80 or 0x02).toByte()
    return out
  }

  /** Wrap a DNS answer in an IP/UDP packet going back to whoever asked [request]. */
  fun wrapResponse(request: UdpPacket, dns: ByteArray): ByteArray {
    val udpLen = 8 + dns.size
    return if (request.ipVersion == 4) {
      val total = 20 + udpLen
      val p = ByteArray(total)
      p[0] = 0x45
      put16(p, 2, total)
      p[6] = 0x40 // don't fragment
      p[8] = 64 // TTL
      p[9] = PROTO_UDP.toByte()
      System.arraycopy(request.dstAddr, 0, p, 12, 4)
      System.arraycopy(request.srcAddr, 0, p, 16, 4)
      put16(p, 10, checksum(p, 0, 20, 0))
      writeUdp(p, 20, request, dns, udpLen)
      put16(p, 26, udpChecksum(p, 20, udpLen, request.dstAddr, request.srcAddr))
      p
    } else {
      val total = 40 + udpLen
      val p = ByteArray(total)
      p[0] = 0x60
      put16(p, 4, udpLen)
      p[6] = PROTO_UDP.toByte()
      p[7] = 64 // hop limit
      System.arraycopy(request.dstAddr, 0, p, 8, 16)
      System.arraycopy(request.srcAddr, 0, p, 24, 16)
      writeUdp(p, 40, request, dns, udpLen)
      put16(p, 46, udpChecksum(p, 40, udpLen, request.dstAddr, request.srcAddr))
      p
    }
  }

  private fun writeUdp(p: ByteArray, at: Int, request: UdpPacket, dns: ByteArray, udpLen: Int) {
    put16(p, at, request.dstPort)
    put16(p, at + 2, request.srcPort)
    put16(p, at + 4, udpLen)
    put16(p, at + 6, 0)
    System.arraycopy(dns, 0, p, at + 8, dns.size)
  }

  private fun udpChecksum(p: ByteArray, udpStart: Int, udpLen: Int, src: ByteArray, dst: ByteArray): Int {
    var sum = 0L
    sum += sumWords(src, 0, src.size)
    sum += sumWords(dst, 0, dst.size)
    sum += PROTO_UDP.toLong()
    sum += udpLen.toLong()
    sum += sumWords(p, udpStart, udpLen)
    val c = fold(sum)
    return if (c == 0) 0xFFFF else c
  }

  private fun checksum(b: ByteArray, start: Int, len: Int, initial: Long): Int = fold(initial + sumWords(b, start, len))

  private fun sumWords(b: ByteArray, start: Int, len: Int): Long {
    var sum = 0L
    var i = start
    val end = start + len
    while (i + 1 < end) {
      sum += u16(b, i).toLong()
      i += 2
    }
    if (i < end) sum += (u8(b, i) shl 8).toLong()
    return sum
  }

  private fun fold(s: Long): Int {
    var sum = s
    while ((sum ushr 16) != 0L) sum = (sum and 0xFFFF) + (sum ushr 16)
    return (sum.inv() and 0xFFFF).toInt()
  }
}
