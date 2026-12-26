# Security Policy

## Security Model (`SPEC-SEC-001`)

DeckTap is built on an **End-to-End Encryption (E2EE)** model:

1. **Zero Cleartext Exposure:** Presentation titles, notes, and control commands are encrypted on the host before wire transmission and decrypted only inside the mobile browser's SubtleCrypto sandbox. Relays (e.g., Cloudflare Quick Tunnels or local LAN switches) see only opaque AES-256-GCM ciphertexts in transit (see the LAN mode limit below).
2. **Ephemeral Secret Transmission via URL `#fragment`:** In accordance with [RFC 3986](https://tools.ietf.org/html/rfc3986#section-3.5), URI `#fragments` are handled strictly client-side by browsers and are never transmitted to HTTP servers or proxy intermediaries in `GET /` requests.
3. **Anti-Shoulder-Surfing PIN Verification:** The URI fragment contains the master key ($K_{enc}$) and an ephemeral pairing token ($T_{pair}$). To prevent an audience member or remote viewer from pairing if they photograph the QR code from the presenter's laptop screen, the mobile app requires entering a 4-digit numeric visual PIN. The host enforces constant-time comparison and locks out after 5 consecutive failed attempts.
4. **Replay & Hijack Defense:** Monotonically increasing sequence counters (`seq`) and per-session tokens ($S_{id}$) are verified on every inbound frame. Captured frames cannot be replayed.
5. **No External JS Build Pipeline:** Static assets are served directly from embedded Go binaries without dynamic remote script CDNs (`unpkg`, `cdnjs`), ensuring no supply-chain tampering.

### Limit: LAN mode
With `-mode local`, the phone page is served over plain HTTP. An attacker who can intercept traffic on that network could replace the page and capture the key. Use LAN mode only on a network you trust.

---

## Reporting a Vulnerability

We take the security of DeckTap seriously. If you believe you have discovered a vulnerability, please report it responsibly:

- **Do NOT open a public GitHub issue.**
- Report vulnerabilities directly via **GitHub Private Vulnerability Reporting** on this repository (under the **Security** tab).
- Please provide:
  - Detailed description of the vulnerability and attack vector.
  - Proof of concept (PoC) or reproducible steps.
  - Affected operating system, browser, and version.

### Response
DeckTap is maintained on a best-effort basis. Reports are answered as soon as possible, and fixes are published as a tagged release with a GitHub Advisory.
