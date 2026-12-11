# DSWD Sanctuary Center Foodstuff Delivery Monitoring System — Defense script

**Target duration:** 13 minutes 20 seconds (including a 4-minute 15-second demo; Q&A excluded). Allow up to 15 minutes for transitions.

**Audience:** IT professor, project reviewers and Sanctuary Center staff.

**Preparation:** Use authorized test Member and Administrator accounts in separate browser sessions. Prefer a test Firebase project or approved disposable records; never use live personal data or expose passwords. Prepare a unique sample item, a clean test period, screenshots and verified test results. Remap the original 22 slides to the following 12-slide flow.

## Slide 01 — Project overview and problem (0:45)

**Show:** Title; three questions: scheduled, delivered, outstanding.

**Say:** Good day, everyone. We are presenting the DSWD Sanctuary Center Foodstuff Delivery Monitoring System. Our project addresses the need for a centralized record of scheduled foodstuff deliveries, actual deliveries and outstanding quantities. Instead of simply storing records, the system supports reconciliation, follow-up and reporting. Our objective is to make these records easier to monitor and trace. It focuses on delivery monitoring, not full inventory or procurement management.

## Slide 02 — Business workflow and scope (0:45)

**Show:** Year/month → lot/item → proposed/actual → catch-up → report.

**Say:** The workflow starts with the year, month and foodstuff lot. There are six categories, including vegetables, meat, grocery items and rice. Staff enter item details, scheduled proposed quantities and actual deliveries. Late deliveries are recorded separately as catch-ups. These records feed the monthly matrix, dashboard and reports. Physical deliveries are still entered by authorized staff; the system automates calculations, not the physical detection of deliveries.

## Slide 03 — Architecture and technology stack (1:00)

**Show:** Diagram: Hosting → Browser; Browser → Authentication; Browser → Security Rules → Firestore.

**Say:** We used HTML, CSS and vanilla JavaScript for the application, with Chart.js for dashboard charts. Our architecture is cloud-based client–server using Firebase as Backend as a Service. Hosting delivers the application files to the browser. The Firebase SDK communicates directly with Firebase Authentication and Cloud Firestore. Authentication verifies identities, while Security Rules control database access. We selected Firebase to reduce the need to maintain a separate application server. Hosting itself does not process our database requests.

## Slide 04 — Database design (0:55)

**Show:** Show Firestore paths: matrices, members, itemCatalog, config/units, auditLogs, notifications, loginLogs, approvalMail.

**Say:** Cloud Firestore is a NoSQL document database. Unlike SQL tables, it uses collections, documents and subcollections. Each matrix is identified by its year, month and lot, and contains related item records, delivery dates, quantities, catch-up entries and comments. The item catalog stores reusable item names scoped to a lot, while separate collections manage members, notifications and logs. Relationships are managed using document IDs and application logic rather than traditional foreign keys.

## Slide 05 — Authentication and authorization (1:00)

**Show:** Registration → email verification → pending → administrator approval → workspace.

**Say:** Authentication and authorization are separate. First, users register with individual accounts and verify their email. On the first verified sign-in, a pending membership is created. Regular users cannot enter until an administrator approves them. The pending page checks approval about every 30 seconds. Administrators can manage users, inspect activity logs and maintain measurement units. We use Firestore Security Rules as the database-level access boundary, not only hidden interface buttons. We still need to verify the published rules through security tests.

## Slide 06 — Delivery calculations (1:00)

**Show:** Example: proposed 10 kg; actual 4 kg; catch-up 5 kg; remaining 1 kg; PHP 100/kg.

**Say:** The monthly order quantity is a planning field; proposed quantity is the total scheduled quantity. Total delivered equals scheduled actual plus catch-up. Undelivered is the proposed quantity minus delivered, with a minimum of zero. For 10 kilograms proposed, 4 delivered on schedule and 5 delivered later, the result is 9 delivered and 1 outstanding. At 100 pesos per kilogram, this means 1,000 pesos proposed, 900 delivered and 100 outstanding. A catch-up arriving in a later month reduces the original order balance while retaining its actual delivery date.

## Slide 07 — Dashboard, reports and collaboration (0:50)

**Show:** Dashboard cards; summary; Comments Center; Print & Export.

**Say:** The dashboard summarizes proposed, delivered and undelivered values, along with completion by value. Overdelivery on one item cannot cancel a shortage on another. We use monetary value because kilograms and pieces cannot be added meaningfully. The delivery summary shows individual items and catch-up records. Comments and notifications support follow-up, while CSV and print-to-PDF reports support reporting. Exported data can be archived, but a tested restore procedure is still an improvement.

## Slide 08 — Transactions and data integrity (0:40)

**Show:** Two browsers load 10 kg; A saves 15; B’s outdated edit is detected.

**Say:** Multiple authorized users may edit the same records. The documented system uses Firestore transactions to compare previously loaded records with current values. If one user saves a change first, another user’s outdated edit should be detected instead of silently overwriting it. Related matrix, audit and catalog updates can be committed together atomically. The explicit stale-value check, not just Firebase’s automatic transaction retries, is important for conflict detection.

## Slide 09 — Testing and validation (0:45)

**Show:** Show completed test table with observed results; if not performed, mark not tested.

**Say:** To evaluate the system, we focus on access control, input validation, delivery calculations, concurrent edits and report accuracy. Our test scenarios include duplicate dates, negative quantities, unauthorized access, late catch-ups and conflicting edits. We compare expected results with observed results and record the evidence. [Present only actual test results here. If any test is pending, identify it as not yet tested.]

## Slide 10 — Limitations and next steps (0:50)

**Show:** Security rules; safe copying; month closing; recovery; connectivity.

**Say:** The system depends on internet connectivity, manual encoding and Firebase service availability. Our proposed improvements are stronger database-level validation and audit integrity checks, non-destructive copying of previous-month items, controlled monthly closing that accommodates late deliveries, and a tested backup restoration procedure. We also recommend reviewing actual usage and capacity before wider deployment. These are future enhancements, not features we are claiming have already been completed.

## Slide 11 — Live demonstration (4:15)

**Show:** Follow timed runbook below; use test accounts and sample records.

**Say:** We will now demonstrate one complete delivery-monitoring scenario. We will record a proposed delivery of 10 kilograms, enter 4 kilograms as scheduled actual, and then log a catch-up of 5 kilograms. We will verify the remaining quantity, inspect the dashboard and summary, and show how the report can be exported.

### Demo runbook (elapsed demo time)

| Time | Action |
|---|---|
| 0:00–0:25 | Sign in with approved test Member; show workspace and period selector. |
| 0:25–1:20 | Select test month and lot, add unique sample item, unit kg, price PHP 100, order 10; add date; proposed 10, actual 4. Point out 6 kg remaining. |
| 1:20–2:00 | Log catch-up of 5 kg, with sample receiver and actual date; verify delivered 9, outstanding 1, Partially Delivered. |
| 2:00–2:35 | Show Dashboard and item summary. Use a clean test lot or explain other existing rows affect totals. |
| 2:35–3:05 | Open cell comment, show follow-up and notification or use a prepared thread. |
| 3:05–3:40 | Show date-range report and CSV or Print / Save PDF. Verify sample row and quantities. |
| 3:40–4:15 | Switch to prepared Administrator session; show Activity Logs or User Management, then return to closing. If switching is slow, show prepared screenshot instead. |

If the connection fails, explain the limitation and switch to prepared screenshots or a recording. Do not describe a simulated save as a real success.

## Slide 12 — Conclusion (0:35)

**Show:** Return to the three questions: scheduled, delivered, outstanding.

**Say:** To conclude, the system brings delivery records, calculations, collaboration and reporting into one shared workspace. Its main contribution is traceable delivery reconciliation, including late deliveries and outstanding quantities. Through managed authentication, database authorization and transaction-based updates, the design supports controlled access and consistent records. Thank you, and we are ready for your questions.

## Presenter handoffs

Assign slides 1–2 (context), 3–5 (architecture/security), 6–8 (business logic), 9–10 (testing/limitations), and 11–12 (demo/closing). Combine blocks if there are fewer presenters. For a strict 10-minute slot, shorten slides 2, 4, 7, 9 and 10 by approximately 25 seconds each and trim the demo to three minutes.

## Evidence note

Based on the supplied README 2 and original presentation script. Source code, deployed rules, email delivery and test results were not revalidated for this revision. Verify actual behavior before making stronger claims.
