import { $, copy } from './common.js';
const v = (id, d) => $('#' + id).value.trim() || `[${d}]`;
const write = () => { $('#letter').value = `To the records officer, ${v('agency', 'police department')}:

Under our state's public records law, I am requesting these records from January 1, 2023 to today:

1. Contracts, quotes, invoices and purchase orders for cell-site simulators, including any from Cognyte (such as FalcoNet), L3Harris, Jacobs/KeyW or TechOps Specialty Vehicles.
2. Policies and training material on using them.
3. Logs showing how often one was used, the type of case, and whether there was a warrant.
4. Rules on how long phone data is kept, including data from people who weren't suspects.
5. Any agreement that limits what you can tell courts or the public about this equipment.
6. Records of lending this equipment to other agencies, or borrowing it from them.

Please send these by email if you can. If you withhold anything, tell me which exemption applies and release the rest. Please tell me before any cost goes over $25.

Thank you,
${v('you', 'your name')}
${v('place', 'your city and state')}`; };
for (const id of ['agency', 'you', 'place']) $('#' + id).addEventListener('input', write); write(); $('#copy').addEventListener('click', () => copy($('#letter').value, 'Copied. Paste it into an email.'));
