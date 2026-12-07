# Connecting a lab analyser

1. Settings → **Analysers** → add the machine. Nirog shows its private address `…/api/analyser/<key>`.
2. On the PC beside the machine run `tools/analyser_bridge.py` (Python 3):
   - network (TCP) machine: `python analyser_bridge.py --url <address> --listen 5000`, and point the machine's host-interface at this PC, port 5000
   - serial (RS-232) machine: `pip install pyserial`, then `python analyser_bridge.py --url <address> --serial COM3 --baud 9600`
   - test without a machine: `set BARCODE=<a collected tube> && python analyser_bridge.py --url <address> --demo`
3. The machine's **sample ID must be the tube barcode** printed by Nirog.
4. Result codes from the machine (the `^^^HB` part of an ASTM `R` record) must equal the **parameter code** of the test in Settings → Test catalogue (`hb`, `wbc`…, any case). Codes that match nothing are ignored.
5. Results appear on the **Lab** page under "From the analyser". A technologist clicks *Take in*; only then do the values enter the result form. The consultant still verifies and releases.

Direct JSON also works (for machines with a modern API or a LIS middleware):
`POST <address>` with `{"barcode": "000101", "results": {"hb": "12.3", "wbc": "7.5"}}`.

Not covered: bidirectional worklists (Nirog does not send orders to the machine), HL7 v2 over MLLP (send ASTM or JSON), machine-specific quirks. Test each machine on the real device before relying on it.
