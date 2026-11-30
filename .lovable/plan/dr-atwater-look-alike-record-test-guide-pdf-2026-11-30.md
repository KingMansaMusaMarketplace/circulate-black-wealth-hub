# Dr. Atwater look-alike record test guide (PDF)

Create a branded, downloadable PDF of the test guide shared in chat. No app changes.

## Contents
- Cover: 1325.AI logo, title "1325 Clinical EMR / EHR — Look-Alike Record Test Guide", "Private preview · sample data only", red PRIVATE & CONFIDENTIAL legal block.
- Page 1: rules for building 3 look-alike records (what to change, what to keep, never type real identifiers).
- Page 2: the 3 case types and the 11-step screen checklist with tick boxes.
- Page 3: results log (worked yes/no, notes) and the doctor sign-off sheet.
- Footer on every page: 1325.AI logo mark, confidentiality line, page number.
- Dr. Atwater is not named on the document (saved rule); it refers to "the testing physician".

## Technical details
- Built with reportlab, saved to /mnt/documents/1325-Clinical-Look-Alike-Test-Guide_v1.pdf.
- Visual QA by rendering each page to images and fixing overlaps or cut-off text; every fact double-checked against the app's screens.
