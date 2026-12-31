# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""TEST-ONLY: forbid non-loopback networking before any Django import."""
import ipaddress
import socket

def local(host):
    if isinstance(host, bytes):
        host = host.decode("ascii")
    if host in (None, "", "localhost"):
        return
    try:
        if ipaddress.ip_address(host).is_loopback:
            return
    except (ValueError, TypeError):
        pass
    raise PermissionError("Disposable LMS fixture prohibits non-loopback network access")

def endpoint(sock, address):
    if sock.family in (socket.AF_INET, socket.AF_INET6):
        if not isinstance(address, tuple) or not address:
            raise PermissionError("Disposable LMS fixture requires a loopback endpoint")
        local(address[0])

_original_getaddrinfo = socket.getaddrinfo
def guarded_getaddrinfo(host, *args, **kwargs):
    local(host)
    return _original_getaddrinfo(host, *args, **kwargs)
socket.getaddrinfo = guarded_getaddrinfo

_original_gethostbyname = socket.gethostbyname
def guarded_gethostbyname(host):
    local(host)
    return _original_gethostbyname(host)
socket.gethostbyname = guarded_gethostbyname

_original_gethostbyname_ex = socket.gethostbyname_ex
def guarded_gethostbyname_ex(host):
    local(host)
    return _original_gethostbyname_ex(host)
socket.gethostbyname_ex = guarded_gethostbyname_ex

_original_connect = socket.socket.connect
def guarded_connect(self, address):
    endpoint(self, address)
    return _original_connect(self, address)
socket.socket.connect = guarded_connect

_original_connect_ex = socket.socket.connect_ex
def guarded_connect_ex(self, address):
    endpoint(self, address)
    return _original_connect_ex(self, address)
socket.socket.connect_ex = guarded_connect_ex

_original_sendto = socket.socket.sendto
def guarded_sendto(self, data, *args):
    if args:
        endpoint(self, args[-1])
    return _original_sendto(self, data, *args)
socket.socket.sendto = guarded_sendto

LOOPBACK_GUARD_ACTIVE = True
