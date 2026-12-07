# Connecting a lab analyser

1. Settings → **Analysers** → add the machine. Nirog shows its private address `…/api/analyser/<key>`.
2. On the PC beside the machine run `tools/analyser_bridge.py` (Python 3):
   - network (TCP) machine: `python analyser_bridge.py --url <address> --listen 5000`, and point the machine's host-interface at this PC, port 5000
   - serial (RS-232) machine: `pip install pyserial`, then `python analyser_bridge.py --url <address> --serial COM3 --baud 9600`
   - test without a machine: `set BARCODE=<a collected tube> && python analyser_bridge.py --url <address> --demo`
3. The machine's **sample ID must be the tube barcode** printed by Nirog.
4. Result codes from the machine (the `^^^HB` part of an ASTM `R` record) must equal the **parameter code** of the test in Settings → Test catalogue (`hb`, `wbc`…, any case). Codes that match nothing are ignored.
5. Results appear on the **Lab** page under "From the analyser". A technologist clicks *Take in*; only then do the values enter the result form. The consultant still verifies and releases.
6. **Automatic take-in** (tick it in Settings → Analysers): a result whose barcode belongs to a collected, unverified sample goes straight into the result form, with no click. Anything that does not match (sample not collected yet, unknown barcode, no matching code) still waits under "From the analyser". Verification stays with the consultant either way, and the critical-value and delta checks run before release.

### Which machines

- Most haematology and chemistry analysers sold in Bangladesh (Sysmex, Mindray, Erba, Beckman, Roche cobas, Snibe, Dirui) speak **ASTM E1381/E1394** over RS-232 or TCP: use the bridge as above.
- A machine that only prints or exports a CSV file: ask the vendor for the LIS (host) interface manual; most have it as an option.
- A LIS middleware or another lab software that can call a web address: send JSON straight to the address, no bridge needed.
- HL7 v2 only: put an HL7-to-JSON converter (for example Mirth Connect) in between.

### Setup checklist for a new machine

1. Add the machine in Settings → Analysers and copy its address.
2. Make sure each test parameter code (Settings → Test catalogue) matches the machine's result code, for example `HB`, `WBC`, `GLU`.
3. Set the machine's LIS / host interface on (ASTM, the port or COM settings from the vendor manual).
4. Run the bridge on the PC beside it; leave it running as a Windows service (for example with NSSM) so it starts with the PC.
5. Print a barcode, collect it, run the sample, and check the value lands in Lab → result entry.

Direct JSON also works (for machines with a modern API or a LIS middleware):
`POST <address>` with `{"barcode": "000101", "results": {"hb": "12.3", "wbc": "7.5"}}`.

Not covered: bidirectional worklists (Nirog does not send orders to the machine), HL7 v2 over MLLP (send ASTM or JSON), machine-specific quirks. Test each machine on the real device before relying on it.
