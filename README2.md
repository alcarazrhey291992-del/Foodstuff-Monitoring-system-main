# DSWD Sanctuary Center Foodstuff Delivery Monitoring System

This cloud-based workspace tracks monthly foodstuff orders, scheduled deliveries, and catch-up deliveries for DSWD Sanctuary Center. Its purpose is to centralize records, reconcile expected and actual deliveries, identify outstanding quantities, support follow-up, and generate traceable reports.

## Project overview

The system addresses the operational need to answer three questions: what was scheduled, what actually arrived, and what remains outstanding. Staff record deliveries manually; the application automates the resulting calculations and summaries.

**Scope:** Delivery monitoring and reconciliation, monthly planning, account approval, collaboration, activity history, and reporting. Full procurement, inventory consumption, stock-on-hand tracking, expiration management, and automated physical delivery detection are outside the current scope. The project does not claim a measured reduction in errors or processing time without evaluation evidence.

**Live site** [Foodstuff Delivery Monitoring System](https://sc-foodstuff-monitoring-system.web.app/)

**Presentation** [10–15 minute defense script](./PRESENTATION-SCRIPT.md)

This guide describes the documented implementation. Confirm that the deployed website and Firestore rules match the repository before relying on any access-control or data-integrity behavior.

## 1. Start at the landing page

The landing page introduces the system and its main tools. Select **Sign In** to open the login form. **Back to home** returns to the landing page. A user with an active, authorized session can enter the workspace directly.

| Control | What it does |
|---|---|
| Sign In | Signs in with the email address and password registered for the account. The email must be verified. |
| Eye icon | Shows or hides the password in the login field. |
| Remember me | Keeps the email/password session available after closing the browser. With it unchecked, the session is limited to the browser session. |
| Forgot password? | Asks Firebase Authentication to send a password-reset email. |
| Request Access | Creates an account using a full name, email, and individual password, then sends an email verification link. |
| Google sign-in | Opens the Google account picker when Google sign-in is enabled for the project. Workspace permissions still apply. |

### Access request and approval

1. Select **Request Access**, create your account, and verify your email from the link Firebase sends.
2. Return and sign in. On the first verified sign-in, the app creates a **Pending** membership record if one does not already exist.
3. An administrator reviews the request in **User Management**. A user who stays on the pending page is checked for approval about every 30 seconds and enters the workspace once approved.
4. Administrators are recognized by an allowlist in both the application and Firestore rules. They must also use a verified email address.

Use **Sign Out** at the bottom of the sidebar. Confirm the prompt to end the Firebase session. The app attempts to record the explicit sign-out in Login History.

## 2. Find your way around

The profile card shows the signed-in name, email, role, and available sign-in information. The role reads **Administrator · Full access** or **Member · Limited access**. The sidebar begins with **Dashboard**, **Monthly Matrix**, and **Catch-up Logs and Delivery Summary**, followed by **Comments**, **Notifications**, and **Print & Export**.

Administrators also see **User Management**, **Activity Logs**, and **Measurement Units**. Open **Login History** from User Management. Direct links to protected views are checked against the account role. The shared Year and Month selectors remain available for Dashboard, Monthly Matrix, and Catch-up Logs and Delivery Summary. Views with their own filters or settings hide those shared controls.

## 3. Monthly Matrix

1. Choose a **Year**, **Month**, and **Lot**. Use **+** beside the Year dropdown to add a year. Each month has an independent matrix for each of the six lots.
2. Pick an item from the lot dropdown or type a name in **Type an item name**. Select **+ Add item**. New and renamed item names are saved to the lot catalog with the matrix change so they can be reused in later months. Blank and duplicate names are flagged. Previously saved unnamed rows are marked for correction.
3. Set the item’s unit, unit price, and monthly order quantity. Choose a date and select **+ Add date column**, then enter each date’s **Proposed** and **Actual** quantities. Duplicate delivery dates within a lot and negative amounts or quantities are rejected.
4. Review the proposed value, delivered value, remaining quantity, and delivery status. If an edit newly creates an overdelivery, the app asks for confirmation. Date and item deletion also ask for confirmation.
5. Select **Log Delivery** for a catch-up delivery. Enter the actual delivery date, positive quantity, and receiver. Remarks are optional. The entry stays attached to the item and the month of its original order, even if its actual delivery date falls in another month.

| Lot | Category |
|---|---|
| Lot 1 | Vegetables and Fruits |
| Lot 2 | Fish and Seafoods |
| Lot 3 | Pork and Beef Meat |
| Lot 4 | Chicken Products and Eggs |
| Lot 5 | Grocery Items |
| Rice | Rice varieties and starter catalog suggestions |

**Table view** displays the editable spreadsheet and scrolls horizontally within the matrix. **Card view** shows one item at a time with Previous and Next controls and is the default on narrow screens. Use **Freeze header** and **Freeze panes** for supported table layouts. Search by item name and choose **All**, **Complete**, or **Incomplete**. Complete includes completed and overdelivered items. Filters change the visible rows. The totals still cover the full lot.

**Copy previous month items** copies item details into the current lot without copying scheduled or actual delivery entries or catch-up history. Confirm carefully if the destination lot already has items, because copying replaces those rows and may remove existing delivery entries and catch-up history. Export and review affected records before proceeding. A non-destructive merge option is a proposed enhancement, not a current feature. **Export CSV** in the matrix downloads the active lot and month.

## 4. Dashboard and delivery calculations

The Dashboard shows the selected month’s total proposed amount, delivered amount, undelivered amount, and **delivery completion by value**. It also shows completion bars per lot, a chart comparing proposed and delivered values across the six lots, and a completion trend for up to six months ending in the selected month. Months without proposed value appear as gaps. Select a lot’s progress row to open its item summary under Catch-up Logs and Delivery Summary.

- **Proposed quantity** is the sum of proposed entries across scheduled delivery dates. The monthly order quantity is a separate planning field.
- **Delivered quantity** is scheduled actual delivery plus catch-up delivery. **Undelivered quantity** is the proposed quantity minus the delivered quantity, floored at zero for each item.
- Monetary amounts use each item’s unit price. Completion by value is the fulfilled share of the proposed value. Overdelivery on one item does not offset another item’s shortage. When a period has no proposed value, it has no completion percentage.
- Quantity totals retain their units. The system does not add kilograms, pieces, and other unlike units into one quantity total. Monetary reports use PHP, and dates and times are presented using the Manila time zone where applicable.

| Condition | Status |
|---|---|
| No proposed or delivered quantity | Not Scheduled |
| Proposed quantity with zero delivered | Pending |
| Delivered quantity is positive and below proposed quantity | Partially Delivered |
| Delivered quantity equals a positive proposed quantity | Completed |
| Delivered quantity is greater than proposed quantity | Overdelivered |

### Calculation reference

For each item, let `P` be the sum of scheduled proposed quantities, `A` the sum of scheduled actual quantities, `C` the sum of catch-up quantities, and `U` the item unit price.

| Metric | Formula |
|---|---|
| Total delivered quantity | `D = A + C` |
| Undelivered quantity | `R = max(0, P - D)` |
| Excess quantity (calculation reference) | `max(0, D - P)` |
| Proposed value | `P × U` |
| Delivered value | `D × U` |
| Undelivered value | `R × U` |
| Completion by value | `(total proposed value - total undelivered value) / total proposed value × 100`, when total proposed value is positive |

The completion formula expresses the documented fulfillment rule: each item's excess is excluded from fulfillment credit, so it cannot offset another item's shortage. A zero-proposed-value period has no completion percentage. Monthly order quantity is not the denominator of scheduled delivery completion. For example, if 100 kg is ordered, 60 kg is proposed, and all 60 kg arrives, scheduled completion is 100%, even though 40 kg has not been scheduled.

**Worked example:** Proposed 10 kg, scheduled actual 4 kg, catch-up 5 kg, unit price PHP 100/kg. Total delivered = 9 kg; undelivered = 1 kg; proposed value = PHP 1,000; delivered value = PHP 900; undelivered value = PHP 100; completion = 90% for this item. If the catch-up arrives the following month, it still reduces the original order month's balance; its actual date is retained for date-range reporting.

**Overdelivery example:** If two items each have PHP 1,000 proposed and delivered values of PHP 1,500 and PHP 500 respectively, total delivery value equals total proposed value, but the fulfilled share is only 75%. The shortage is PHP 500, not zero.

## 5. Catch-up Logs and Delivery Summary

The first table lists catch-up deliveries for orders in the selected month across all lots. Each row includes the actual delivery date, lot, item, quantity and unit, receiver, and remarks.

Below it, **Item Delivery Summary** lists unit price, proposed and delivered quantities, delivered value, undelivered quantity and value, and delivery status. It includes lot subtotals and a month grand total. Use its status buttons, item search, and lot dropdown to refine the rows. Click an item to open it in the Monthly Matrix. **Export CSV** exports the filtered summary, and **Print / Save PDF** prints the summary table.

## 6. Comments and Notifications

- In the matrix, open a cell discussion using its **+** comment marker or by right-clicking the cell. Threads can have replies and an open or resolved status.
- **Comments Center** lets you browse discussions across months and lots, open the source matrix cell, reply, resolve or reopen threads, and edit or delete where permitted. **Posted from** and **Posted to** filter by the original comment date, inclusive in Asia/Manila. Other filters include lot, item, status, author, and unread state.
- **Notifications** is a live activity feed for comments, replies, and status changes. An alert can open the relevant discussion. Read items individually or use **Mark all read**. Read markers are tracked in the browser.
- The Notifications view also has a **This lot’s comments** section. Use Comments Center when you need to search or review discussions across multiple lots.

## 7. Print & Export

| Action | Output |
|---|---|
| Monthly Matrix → Export CSV | Active lot and month, with date columns, quantities, and catch-up history. |
| Catch-up Logs and Delivery Summary → Export CSV or Print / Save PDF | Filtered monthly item delivery summary. |
| Print & Export → select Lot, From, and To | Date-range report by item and delivery date. Both boundary dates are included. The report shows scheduled actual and catch-up quantities separately and can include dates from multiple months. |
| Print & Export → Export all data | CSV or JSON for one year or all years, with matrix records, units, discussions, and notifications. Administrator exports also include audit history. |

Exported CSV and JSON files can support archiving and backup. The documented version does not establish an automated restore workflow or a tested disaster-recovery guarantee. Store exports securely and restrict access to authorized staff.

## 8. Administration

| View | What administrators can do |
|---|---|
| User Management | Review member status and last login, approve pending requests, revoke access, and restore eligible members. The signed-in administrator’s role is checked before access is granted. |
| Login History | Open the tab through User Management to review dated access events. Filter by email, event, and date range. The page also shows pending requests with accept and reject actions. |
| Activity Logs | Filter recorded changes by date, author, and lot. Entries include actor, time, lot and period, action, and available old and new values. The documented rules restrict audit reads to administrators while authorized matrix edits can create audit entries. Verify the currently published rules, including update/delete restrictions and validation of audit authorship. |
| Measurement Units | Add a measurement unit for use in matrix rows and review the fixed lot categories. Approved members can read available units while write access is restricted to administrators by the documented rules. |

**Approval email:** The **Approve** action in User Management saves approval and queues the confirmation in `approvalMail` together. The separate **Accept** action on the Login History page updates access directly. Use User Management when you want the approval email queued. Delivery requires a configured SMTP sender and the Firebase Trigger Email extension on Blaze. The application can queue messages without the extension, but a queued message does not prove delivery. [Firebase Trigger Email setup](https://firebase.google.com/docs/extensions/official/firestore-send-email)

## 9. Architecture, data model, and security

The site uses a cloud-based client–server architecture with Firebase as Backend as a Service (BaaS). The browser runs plain HTML, CSS, and JavaScript. Firebase Hosting serves `public/`. Firebase Authentication handles credentials and verification. Firestore stores membership, delivery data, collaboration, and audit records. The pinned Firebase SDK modules are served from `public/vendor/firebase/`. Chart.js is loaded separately for Dashboard charts.

### Architecture

```mermaid
flowchart TD
    H[Firebase Hosting: static application files] --> B[Browser: HTML, CSS, JavaScript, Chart.js, Firebase SDK]
    B --> A[Firebase Authentication: identity and tokens]
    B --> R[Firestore Security Rules: authorization and enforced validation]
    A -. Authenticated identity .-> R
    R --> F[Cloud Firestore: persistent documents]
    F -. Queued approval mail .-> E[Optional Trigger Email extension and SMTP]
```

Hosting delivers static files; the browser communicates with Authentication and Firestore via the Firebase SDK. It does not require a separately maintained PHP or Node.js application server. JavaScript contains the application behavior and reporting logic. Security Rules enforce database operations; client-side checks alone are not a security boundary.

### Logical Firestore data model

Cloud Firestore is a NoSQL document database. Collections and subcollections organize records by monitoring period and lot. Document IDs and application-managed relationships replace traditional SQL foreign keys; referential integrity is not automatically provided by Firestore.

| Firestore path | Contents |
|---|---|
| `members/{email}` | Membership requests and access status. |
| `matrices/{year}_{month}_{lot}` | Lot matrix and its items, delivery dates, quantity entries, catch-up deliveries, item-name claims, and comments. Replies are stored under comments. |
| `itemCatalog/{itemId}` | Reusable item names scoped to a lot. |
| `config/units` | Shared measurement-unit list. |
| `notifications/{id}`, `loginLogs/{id}`, `auditLogs/{id}` | Collaboration alerts, access events, and workspace changes. |
| `approvalMail/{id}` | Queued access-approval messages. |

### Transactions and data integrity

Matrix changes use a transaction to check previously loaded records against current values and commit related updates, audit entries, and catalog changes together. If another browser already changed a record, reload and review the latest values before retrying. Firestore may retry a transaction when a read document changes; the application's explicit stale-value comparison is what prevents unintended overwrites in the documented workflow. Atomicity applies to operations included in that transaction. Transactions require connectivity.

### Authentication, authorization, and logging

- Authentication verifies an identity through Firebase Authentication; email verification alone does not establish employment or workspace permission.
- Authorization requires a verified administrator on the allowlist or an approved member. The administrator allowlist is maintained in the application and rules. Firestore rules, not the sidebar alone, must enforce protected access.
- Application validation flags blank/duplicate names, duplicate delivery dates, negative quantities and prices, and invalid catch-up quantities. Equivalent backend constraints must be verified rather than assumed.
- Audit logs record workspace changes; Login History records access events, including attempted logging of explicit sign-out. These logs do not prove that every possible session termination or external change is recorded.
- Verify that audit records cannot be independently fabricated, modified, or deleted by unauthorized users. Do not describe the logs as tamper-proof without testing.
- Access rules in the repository take effect on the live database after publishing them to Firebase. Use a separate test project or emulator when testing security rules and destructive operations where possible.

## 10. Run and deploy

Open a terminal in the folder containing `firebase.json`, `.firebaserc`, and `firestore.rules`. To serve the files locally with Python:

```cmd
python -m http.server 5500 --bind 127.0.0.1 --directory public
```

Use [localhost:5500](http://localhost:5500/) so the browser loads JavaScript modules over HTTP. The local site uses the configured Firebase project. Use authorized test accounts and data.

For production, install the Firebase CLI, sign in with a Google account that has project deployment access, and confirm `sc-foodstuff-monitoring-system` appears in `firebase projects:list`. Review the rules already deployed in Firebase before publishing your workspace version.

```cmd
firebase deploy --only firestore:rules --project sc-foodstuff-monitoring-system
firebase deploy --only hosting --project sc-foodstuff-monitoring-system
```

Enable the intended Firebase Authentication providers and ensure the hosted domain is authorized. After deploying, verify sign-in, administrator/member navigation, a custom item save and reuse in another month, catch-up totals, and CSV/PDF output using test data. [Firebase Hosting deployment](https://firebase.google.com/docs/hosting/quickstart)

| Symptom | What to check |
|---|---|
| Page opens from a `file:///` address | Use localhost or the hosted URL. |
| Sign-in could not load | Confirm Hosting serves the latest files. Hard-refresh once and check the browser console for the first **Unable to load the application** error. |
| `auth/unauthorized-domain` | Check **Authentication → Settings → Authorized domains** for the hostname being used. |
| Firebase denies an item save | Compare the published rules with local `firestore.rules`. The `itemCatalog` match must be at database root alongside the `matrices` match. Verify the account’s email and membership approval. |
| Approval email absent | Confirm the request was approved in User Management and check the Trigger Email extension, SMTP configuration, and the mail document’s delivery state. |


## 11. Verification checklist (proposed test plan)

Record the environment, date, test account role, observed result, evidence, and pass/fail status. These are expected outcomes, not claims that tests have already passed.

| Test | Expected result |
|---|---|
| Unverified account / verified pending account | No workspace access; pending user can wait for approval. |
| Approved member / administrator | Correct workspace and permitted administrative access. |
| Member directly requests protected data or unit writes | Security Rules deny unauthorized operations. |
| Revoke a member with an active session | Protected operations are denied after revocation is applied. |
| Blank name, duplicate item/date, negative price/quantity | Invalid application inputs are rejected; test backend enforcement separately. |
| Custom item in one month, then another month/device | Saved catalog name can be reused within the same lot. |
| Proposed 10, actual 4, catch-up 5 | Delivered 9, remaining 1; monetary reports reconcile. |
| Catch-up across month boundary | Original order balance updates; actual date appears in appropriate date-range report. |
| Overdelivery and another item's shortage | Excess cannot cancel the shortage in completion. |
| Zero proposed value | No completion percentage; trend gap. |
| Concurrent edits to one record | Outdated save is detected; latest value is available for review. |
| Disconnect during transaction | Save is not falsely presented as successful; retry after reconnecting. |
| Audit create/update/delete and actor identity | Valid audit behavior; unauthorized fabrication or mutation rejected if enforced. |
| Copy previous month into nonempty matrix | Warning shown; replacement behavior is understood and tested on disposable records. |
| Filtered summary, CSV and print/PDF | Output matches the selected scope and reconciles with recorded data. |
| Approval with email delivery unavailable | Approval can persist independently; email is not reported delivered merely because queued. |

## 12. Limitations and proposed improvements

The following are not represented as implemented features:

- Stronger database-level field validation and automated Security Rules tests, including audit-log integrity and actor/timestamp checks.
- Non-destructive previous-month copying and permission restrictions for destructive operations.
- A controlled monthly closing workflow that supports authorized late catch-up adjustments without silently altering finalized reports; historical price snapshots where required.
- A separate unscheduled-order indicator (`monthly order quantity - scheduled proposed quantity`, floored at zero) so delivery completion is not mistaken for monthly order fulfillment.
- A tested restore and recovery procedure, including protected exports and retention rules.
- More granular roles and trusted administrator-role management instead of maintaining email allowlists in multiple files.
- Consistent approval actions and delivery-state feedback for optional email notifications; cross-device read status if required.
- Supplier and delivery-document references, if required by the organization's workflow.
- Capacity and cost testing for anticipated users and record volumes; internet connectivity and Firebase service usage remain operational dependencies.

## 13. Handover and reference documentation

For institutional use, confirm organizational ownership of the Firebase project and repository, assign deployment and administration responsibilities, document incident response and backup retention, and avoid exposing real personnel information or passwords in demos. Review applicable privacy and data-handling requirements before production use; authentication and access control alone do not establish legal compliance.

- [Firebase Authentication](https://firebase.google.com/docs/auth)
- [Cloud Firestore data model](https://firebase.google.com/docs/firestore/data-model)
- [Transactions and batched writes](https://firebase.google.com/docs/firestore/manage-data/transactions)
- [Firestore Security Rules](https://firebase.google.com/docs/firestore/security/get-started)
- [Firebase Hosting](https://firebase.google.com/docs/hosting)
- [Trigger Email extension](https://firebase.google.com/docs/extensions/official/firestore-send-email)
