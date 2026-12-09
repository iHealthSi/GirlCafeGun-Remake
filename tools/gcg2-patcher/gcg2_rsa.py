"""RSA PKCS#1 v1.5 SHA-256 signatures with the Python standard library only.

The game's updater (docs/update-format.md) checks `manifest.sig`: a raw RSA PKCS#1 v1.5 SHA-256 signature of the exact
manifest bytes, with the signer's public key in `publisher.der` (X.509 SubjectPublicKeyInfo). This module makes a key,
signs and verifies that way, so the patcher needs no Java and no `cryptography` package.

The private key is a JSON file of hex integers. Keep it private: whoever holds it can sign packages with your
fingerprint.
"""
from __future__ import annotations

import hashlib
import json
import secrets
from pathlib import Path

E = 65537
BITS = 3072
RSA_OID = bytes.fromhex('06092a864886f70d010101')
SHA256_PREFIX = bytes.fromhex('3031300d060960864801650304020105000420')
SMALL_PRIMES = [p for p in range(3, 2000, 2) if all(p % q for q in range(3, int(p ** 0.5) + 1, 2))]


def _probable_prime(n: int, rounds: int = 40) -> bool:
    if n < 2:
        return False
    for p in SMALL_PRIMES:
        if n % p == 0:
            return n == p
    d, s = n - 1, 0
    while d % 2 == 0:
        d //= 2
        s += 1
    for _ in range(rounds):
        a = secrets.randbelow(n - 3) + 2
        x = pow(a, d, n)
        if x in (1, n - 1):
            continue
        for _ in range(s - 1):
            x = pow(x, 2, n)
            if x == n - 1:
                break
        else:
            return False
    return True


def _prime(bits: int) -> int:
    while True:
        n = secrets.randbits(bits) | (1 << (bits - 1)) | (1 << (bits - 2)) | 1
        if (n - 1) % E and _probable_prime(n):
            return n


def generate(bits: int = BITS) -> dict:
    while True:
        p, q = _prime(bits // 2), _prime(bits // 2)
        n = p * q
        if p != q and n.bit_length() == bits:
            break
    d = pow(E, -1, (p - 1) * (q - 1))
    return {'n': n, 'e': E, 'd': d, 'p': p, 'q': q}


def save_private(key: dict, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({k: format(v, 'x') for k, v in key.items()}, indent=1) + '\n', encoding='ascii')


def load_private(path: Path) -> dict:
    raw = json.loads(Path(path).read_text(encoding='ascii'))
    key = {k: int(v, 16) for k, v in raw.items()}
    if key['n'] != key['p'] * key['q'] or pow(pow(2, key['e'], key['n']), key['d'], key['n']) != 2:
        raise ValueError('Broken private key file: %s' % path)
    return key


# --- DER ---------------------------------------------------------------------------------------------------------

def _len(n: int) -> bytes:
    if n < 0x80:
        return bytes([n])
    body = n.to_bytes((n.bit_length() + 7) // 8, 'big')
    return bytes([0x80 | len(body)]) + body


def _tlv(tag: int, body: bytes) -> bytes:
    return bytes([tag]) + _len(len(body)) + body


def _int(x: int) -> bytes:
    return _tlv(0x02, x.to_bytes(x.bit_length() // 8 + 1, 'big'))


def public_der(key: dict) -> bytes:
    """X.509 SubjectPublicKeyInfo of the key, as `publisher.der` holds it."""
    algorithm = _tlv(0x30, RSA_OID + b'\x05\x00')
    rsa_key = _tlv(0x30, _int(key['n']) + _int(key['e']))
    return _tlv(0x30, algorithm + _tlv(0x03, b'\x00' + rsa_key))


def _read(data: bytes, at: int) -> tuple[int, bytes, int]:
    if at + 2 > len(data):
        raise ValueError('Truncated DER')
    tag, first = data[at], data[at + 1]
    at += 2
    if first < 0x80:
        size = first
    else:
        count = first & 0x7F
        if not 1 <= count <= 4 or at + count > len(data):
            raise ValueError('Bad DER length')
        size = int.from_bytes(data[at:at + count], 'big')
        at += count
    if at + size > len(data):
        raise ValueError('Truncated DER')
    return tag, data[at:at + size], at + size


def parse_public_der(der: bytes) -> dict:
    tag, body, end = _read(der, 0)
    if tag != 0x30 or end != len(der):
        raise ValueError('Not a public key (SubjectPublicKeyInfo)')
    tag, algorithm, at = _read(body, 0)
    if tag != 0x30 or not algorithm.startswith(RSA_OID):
        raise ValueError('Not an RSA public key')
    tag, bits, at = _read(body, at)
    if tag != 0x03 or not bits or bits[0] != 0 or at != len(body):
        raise ValueError('Bad public key bit string')
    tag, seq, end = _read(bits, 1)
    if tag != 0x30:
        raise ValueError('Bad RSA public key')
    tag, n, at = _read(seq, 0)
    tag2, e, at = _read(seq, at)
    if tag != 0x02 or tag2 != 0x02 or at != len(seq):
        raise ValueError('Bad RSA public key integers')
    return {'n': int.from_bytes(n, 'big'), 'e': int.from_bytes(e, 'big')}


def fingerprint(der: bytes) -> str:
    """What the game shows on its Trust once screen: SHA-256 of publisher.der."""
    return hashlib.sha256(der).hexdigest()


# --- PKCS#1 v1.5 -------------------------------------------------------------------------------------------------

def _encoded(data: bytes, size: int) -> int:
    t = SHA256_PREFIX + hashlib.sha256(data).digest()
    if size < len(t) + 11:
        raise ValueError('Key too small')
    return int.from_bytes(b'\x00\x01' + b'\xff' * (size - len(t) - 3) + b'\x00' + t, 'big')


def sign(data: bytes, key: dict) -> bytes:
    size = (key['n'].bit_length() + 7) // 8
    m = _encoded(data, size)
    p, q, d = key['p'], key['q'], key['d']
    # CRT: four times faster than pow(m, d, n), same result.
    m1, m2 = pow(m, d % (p - 1), p), pow(m, d % (q - 1), q)
    s = m2 + q * ((pow(q, -1, p) * (m1 - m2)) % p)
    if pow(s, key['e'], key['n']) != m:
        raise ValueError('Signature self-check failed')
    return s.to_bytes(size, 'big')


def verify(data: bytes, signature: bytes, public: dict) -> bool:
    size = (public['n'].bit_length() + 7) // 8
    if len(signature) != size:
        return False
    s = int.from_bytes(signature, 'big')
    if s >= public['n']:
        return False
    return pow(s, public['e'], public['n']) == _encoded(data, size)
