#!/usr/bin/env python3
"""Nirog analyser bridge: reads results from a lab machine and posts them to Nirog.

The machine side is read in one of two ways:
  --serial COM3 --baud 9600     (needs `pip install pyserial`) ASTM frames over an RS-232 cable
  --listen 5000                 the machine connects to this PC over the network (TCP) and sends ASTM text
Nirog side: --url http://SERVER:8080/api/analyser/<KEY>   (the address shown in Settings -> Analysers)

Nothing the machine sends reaches a report on its own: a technologist takes each result in on the Lab page.
Run it as a service on the PC that sits next to the machine. Test without a machine:  python analyser_bridge.py --url ... --demo
"""
import argparse
import socket
import sys
import urllib.request

ENQ, ACK, EOT, STX, ETX, LF, CR = b'\x05', b'\x06', b'\x04', b'\x02', b'\x03', b'\n', b'\r'


def post(url, text):
    req = urllib.request.Request(url, data=text.encode('utf8'), headers={'Content-Type': 'text/plain'}, method='POST')
    with urllib.request.urlopen(req, timeout=15) as r:
        print('Nirog replied', r.status, r.read().decode()[:120], flush=True)


def clean(frame):
    """Strip ASTM framing (STX, frame number, ETX, checksum) and return the record lines."""
    text = frame.replace(STX, b'').split(ETX)[0].decode('latin-1')
    return text[1:] if text[:1].isdigit() else text


def serve_tcp(port, url):
    srv = socket.socket(); srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); srv.bind(('0.0.0.0', port)); srv.listen(1)
    print('Waiting for the machine on port', port, flush=True)
    while True:
        conn, addr = srv.accept(); print('Machine connected from', addr[0], flush=True)
        buf, records = b'', []
        with conn:
            while True:
                chunk = conn.recv(4096)
                if not chunk:
                    break
                buf += chunk
                if ENQ in chunk:
                    conn.sendall(ACK)
                while STX in buf and ETX in buf:
                    frame, _, buf = buf.partition(LF) if LF in buf else (buf, b'', b'')
                    records.append(clean(frame)); conn.sendall(ACK)
                if EOT in chunk or (records and not buf):
                    pass
        if records:
            post(url, '\r'.join(records))


def serve_serial(port, baud, url):
    import serial  # pip install pyserial
    ser = serial.Serial(port, baud, timeout=2); buf, records = b'', []
    print('Reading', port, flush=True)
    while True:
        b = ser.read(1)
        if not b:
            continue
        if b == ENQ:
            ser.write(ACK)
        elif b == EOT:
            if records:
                post(url, '\r'.join(records)); records = []
        else:
            buf += b
            if b == LF:
                records.append(clean(buf)); buf = b''; ser.write(ACK)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--url', required=True)
    ap.add_argument('--serial'); ap.add_argument('--baud', type=int, default=9600)
    ap.add_argument('--listen', type=int)
    ap.add_argument('--demo', action='store_true', help='post one sample result set (set BARCODE=...)')
    a = ap.parse_args()
    if a.demo:
        import os
        post(a.url, 'H|\\^&\rP|1\rO|1|%s||^^^CBC\rR|1|^^^hb|11.2|g/dL||L\rR|2|^^^wbc|7.5|x10^9/L||N\rL|1|N' % os.environ.get('BARCODE', '000101'))
    elif a.serial:
        serve_serial(a.serial, a.baud, a.url)
    elif a.listen:
        serve_tcp(a.listen, a.url)
    else:
        sys.exit('Pick --serial, --listen or --demo')
