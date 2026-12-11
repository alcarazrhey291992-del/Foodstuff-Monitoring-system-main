# Foodstuff Delivery Monitoring System — Recorded presentation script

**Target finished runtime:** 11:20, excluding Q&A. Allow up to 15 minutes if needed.

**Production setup:** Record narration and screen capture separately in 1080p, using authorized test accounts and sample data. Keep one consistent test item, month, lot, and price throughout. Cut pauses, typing, loading, and account switching; retain visible save results and error messages. Use screenshots or diagrams only when clearly identified as illustrations. Never show passwords, personal emails, or real receiver names. Timings are editing targets, not measured runtime.

## Slide 01 — Project overview and problem (0:45)

**Show / edit:** Presenter on camera, then cut to system landing page. Overlay: Scheduled • Delivered • Outstanding.

**Voice-over:** Good day, everyone. We are presenting the DSWD Sanctuary Center Foodstuff Delivery Monitoring System. The project addresses the need for a centralized record of scheduled foodstuff deliveries, actual deliveries, and outstanding quantities. Our objective is to simplify delivery reconciliation, follow-up, and reporting. Rather than developing a full inventory or procurement system, we focus on monitoring what was expected, what arrived, and what still needs to be delivered. -maybe add a personal story here why we come up with it and issue from your work 

## Slide 02 — Business workflow and scope (0:40)

**Show / edit:** Animate the process: Year and month → Lot and item → Proposed and actual → Catch-up → Reports.

**Voice-over:** The monitoring process begins by selecting the year, month, and foodstuff lot. Staff enter item details, scheduled proposed quantities, and actual deliveries. When a delivery arrives late, it is recorded separately as a catch-up. The saved records feed the monthly matrix, dashboard, and reports. Physical deliveries are still encoded by authorized staff; the system automates the reconciliation and calculations.

## Slide 03 — Architecture and technology stack (0:55)

**Show / edit:** Show architecture diagram. Animate Hosting → browser, browser → Authentication, browser → Security Rules → Firestore. Label Chart.js in browser.

**Voice-over:** Our application uses HTML, CSS, and vanilla JavaScript, with Chart.js for dashboard visualizations. We follow a cloud-based client-server architecture using Firebase as Backend as a Service. Firebase Hosting serves application files to the browser, while the Firebase SDK communicates directly with Firebase Authentication and Cloud Firestore. Authentication verifies the user, and Firestore Security Rules determine which database operations are allowed. This reduces the need to maintain a separate application server. Hosting itself does not process database requests.

## Slide 04 — Database design (0:50)

**Show / edit:** Animate collection tree: matrices/{year}_{month}_{lot}, members, itemCatalog, config/units, notifications, loginLogs, auditLogs, approvalMail. Expand matrix subcollections.

**Voice-over:** Cloud Firestore is a NoSQL document database. Instead of relational tables, it uses collections, documents, and subcollections. Each matrix is identified by year, month, and lot. Related records include items, delivery dates, quantity entries, catch-up deliveries, item-name claims, and comments. The separate item catalog supports reusable names for each lot. Other collections store membership and activity records. Relationships are maintained through document IDs and application logic rather than traditional foreign keys.

## Slide 05 — Authentication and authorization (0:50)

**Show / edit:** Use edited clips: registration screen → verified account → pending page → administrator approval → authorized workspace. Hide all credentials.

**Voice-over:** Authentication verifies identity, while authorization determines access. Users register with individual accounts and verify their email. On their first verified sign-in, a pending membership record is created. A regular user needs administrator approval to enter the workspace. The pending page checks the approval status approximately every 30 seconds. Administrators also have access to protected functions such as user management, activity logs, and measurement units. Firestore Security Rules provide database-level access control; the published rules must be tested to verify enforcement.

## Slide 06 — Delivery calculations (0:55)

**Show / edit:** Animate 10 kg proposed → 4 kg actual → 5 kg catch-up → 9 kg total delivered / 1 kg outstanding. Show ₱100/kg; then 90% completion for this item.

**Voice-over:** Monthly order quantity is a separate planning field. Proposed quantity means the total scheduled quantity. Total delivered equals scheduled actual plus catch-up. Outstanding quantity is proposed minus delivered, floored at zero. For ten kilograms proposed, four delivered on schedule, and five delivered later, nine kilograms have been delivered and one remains outstanding. At one hundred pesos per kilogram, the proposed value is one thousand pesos and the outstanding value is one hundred. A late delivery can reduce the original order month’s balance while retaining its actual arrival date.

## Slide 07 — Dashboard, reports and collaboration (0:45)

**Show / edit:** Show dashboard, summary, Comments Center and report output. Add overlay: excess on one item does not offset shortage on another.

**Voice-over:** The dashboard summarizes proposed, delivered, and undelivered values, and delivery completion by value. Excess on one item does not cancel another item’s shortage. Monetary value provides a common measure without combining incompatible units such as kilograms and pieces. The delivery summary shows item-level and catch-up records. Comments and notifications support follow-up. CSV and print-to-PDF reports support reporting and archiving; tested backup restoration remains an improvement.

## Slide 08 — Transactions and data integrity (0:45)

**Show / edit:** Split-screen: two sessions load same record at 10 kg. A saves 15 kg; B attempts stale 20 kg. Show actual conflict message if observed; otherwise label diagram illustrative.

**Voice-over:** Multiple staff may edit the same record. The documented system uses Firestore transactions to compare previously loaded data with current values before saving. For example, if one user changes ten kilograms to fifteen, a second user’s outdated edit should be detected rather than silently overwriting that change. Related matrix, audit, and catalog updates can be committed atomically. The explicit stale-value comparison is important because automatic transaction retries alone do not guarantee that every outdated edit is rejected.

## Slide 09 — Testing and validation (0:40)

**Show / edit:** Show actual test result table and brief evidence clips: duplicate date, negative quantity, unauthorized access, late delivery, concurrent editing, export reconciliation.

**Voice-over:** Our evaluation focuses on input validation, access control, delivery computations, concurrent edits, and report accuracy. We compare the expected result of each test scenario against the observed behavior. This helps us identify issues before wider deployment. [Insert a brief summary of tests actually performed and their results; mark any unperformed tests as not tested.]

## Slide 10 — Limitations and next steps (0:40)

**Show / edit:** Slide with four concise items: connectivity, safer data changes, security verification, recovery.

**Voice-over:** The system depends on cloud connectivity and manual encoding of physical deliveries. Recommended improvements include stronger database-level validation and audit integrity checks, safer copying of previous-month items, controlled month closing that accounts for late deliveries, and a tested restoration procedure. These are proposed enhancements. Before wider deployment, we also recommend reviewing actual usage and capacity.

## Slide 11 — Edited system demonstration (3:00)

Record each clip independently. The times below are relative to the start of the demo. Use the same persisted example throughout.

### 0:00–0:15 — Workspace

**Show / edit:** Cut from login page to signed-in test Member workspace; no password visible.

**Voice-over:** We begin with an approved Member account and select the test year, month, and foodstuff lot.

### 0:15–0:55 — Create delivery

**Show / edit:** Add sample item, kg, ₱100, order 10, date, proposed 10 and actual 4. Cut typing and waiting; show saved row.

**Voice-over:** For this example, we enter ten kilograms at one hundred pesos per kilogram. The scheduled proposal is ten kilograms, and four kilograms have arrived. The system shows six kilograms outstanding.

### 0:55–1:25 — Catch-up

**Show / edit:** Open Log Delivery, enter 5 kg, sample receiver and actual date. Show persisted 9 delivered, 1 outstanding.

**Voice-over:** When five more kilograms arrive, we record them as a catch-up. The total delivered becomes nine kilograms, leaving one kilogram outstanding. The status is Partially Delivered.

### 1:25–1:50 — Dashboard and summary

**Show / edit:** Show sample row and dashboard. Use isolated test data or label other totals.

**Voice-over:** The item delivery summary reflects the updated quantities and values. In a clean test month, the proposed value is one thousand pesos, nine hundred is delivered, and one hundred remains outstanding.

### 1:50–2:10 — Collaboration

**Show / edit:** Open cell comment, then actual notification or prepared thread.

**Voice-over:** Staff can attach a comment to a delivery cell and follow up using the Comments Center and notifications.

### 2:10–2:35 — Reporting

**Show / edit:** Choose date range; show generated report and downloaded CSV or print preview.

**Voice-over:** Authorized users can generate date-range reports, export CSV, or print the report. Scheduled actual and catch-up quantities remain separate.

### 2:35–3:00 — Administration

**Show / edit:** Cut to prepared Administrator session; show Activity Logs and/or User Management. Hide actual staff identity.

**Voice-over:** Finally, the administrator can review recorded changes and manage membership. Activity Logs help trace who changed a record and when.

## Slide 12 — Conclusion (0:35)

**Show / edit:** Presenter on camera; fade to system title and team credits.

**Voice-over:** To conclude, our system brings delivery monitoring, reconciliation, collaboration, and reporting into one shared workspace. Its main contribution is a traceable record of scheduled deliveries, actual deliveries, late deliveries, and outstanding balances. Managed authentication, database authorization, and transaction-based updates support controlled access and consistent records. Thank you for watching.

## Editing and handoff checklist

- Assign slides 1–2, 3–5, 6–8, 9–10, and 11–12 as recording blocks; combine if needed.
- Use simple cuts, consistent audio volume and captions for technical terms.
- Leave enough time to read diagrams and actual results; avoid speeding up important evidence.
- Verify the final exported video length, captions, privacy, and consistency of the sample data.

**Evidence note:** Based on README 2 and the previous script; current code, deployed rules and test results have not been independently revalidated. Only show verified behavior as actual evidence.
