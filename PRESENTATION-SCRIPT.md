# Foodstuff Delivery Monitoring System

Presentation script for the DSWD Sanctuary Center

**Suggested length** 20–25 minutes with a short demonstration  
**Audience** Sanctuary Center staff, administrators, and project reviewers  
**Demo setup** Use an approved test Member account, an Administrator account, and test orders. Use sample receiver names and keep passwords and verification messages off-screen.

## Slide 1 — What the system does

**Show** Landing page and system title.

**Say** “Good day. This is the DSWD Sanctuary Center Foodstuff Delivery Monitoring System. We built one workspace for recording foodstuff orders, checking deliveries, and following up on shortages. It answers three questions that come up during monthly monitoring. What was supposed to arrive? What actually arrived? What is still outstanding? I’ll start on the public landing page and show how an order moves through the system, from entry to reporting.”

## Slide 2 — From an order to a report

**Show** Year and month → Lot and item → Order and scheduled deliveries → Actual and catch-up deliveries → Dashboard and reports.

**Say** “Every record starts with an order month and a foodstuff lot. Within that lot, staff maintain item rows and record proposed and actual quantities by delivery date. A delayed delivery can be logged separately as a catch-up. The Dashboard, delivery summary, and reports all use those saved records. For example, if 10 kilograms were proposed, 4 arrived on schedule, and 5 arrived later as catch-up, the system shows 9 kilograms delivered and 1 kilogram still outstanding.”

## Slide 3 — Landing page

**Show** Sanctuary Center heading, the three feature descriptions, and **Sign In**.

**Say** “The landing page identifies the system and introduces the Monthly Matrix, Dashboard, and Comments workspace. Select Sign In to open the login form. Back to home returns to the landing page. A user with an active authorized session can enter the workspace directly. This public page introduces the system without displaying any order records.”

## Slide 4 — Sign in, password visibility, and account recovery

**Show** The login form and the **Forgot password?** and **Request Access** options.

**Say** “Each user signs in with their own email and password. The eye icon reveals or hides what was typed, and the password is hidden again when the app switches authentication screens. Remember me keeps an email-and-password session available after the browser closes. Without it, the session is limited to the browser session. Forgot password sends a reset link to the account’s email. Existing users can also use Google sign-in when that provider is enabled. Both methods still require a verified email and workspace authorization.”

## Slide 5 — Account requests and approval

**Show** Request Access → Verify email → Sign in → Request pending → Administrator approval.

**Say** “A new user selects Request Access, enters a full name, email, and password, then follows the verification link from Firebase. On the first verified sign-in, the app creates the membership request. This is when the request appears for administrators. Until approved, the user sees Request pending. If they keep that page open, the app checks approval about every 30 seconds and opens the workspace once access is granted. A user who has closed the page can return and sign in again.”

## Slide 6 — Roles, navigation, and sign-out

**Show** Sidebar with the profile card, Workspace, Administration, and the red **Sign Out** button.

**Say** “The profile card shows the signed-in identity and whether the account is an Administrator or Member. The Workspace links start with Dashboard, Monthly Matrix, and Catch-up Logs and Delivery Summary. Comments, Notifications, and Print & Export follow. Administrators also see User Management, Activity Logs, and Measurement Units. Login History is a tab within User Management. Selecting a link changes the view in the same workspace. On smaller screens the sidebar opens from the menu button. At the bottom, Sign Out asks for confirmation before ending the session. The application attempts to record the explicit sign-out in Login History.”

## Slide 7 — Select the year, month, and lot

**Show** Year and Month dropdowns, the add-year **+** button, and all six lot tabs in Monthly Matrix.

**Say** “Start by checking the year, month, and lot. Each period has six independent sets of records. Lot 1 is Vegetables and Fruits, Lot 2 is Fish and Seafoods, Lot 3 is Pork and Beef Meat, Lot 4 is Chicken Products and Eggs, Lot 5 is Grocery Items, and Rice has its own tab. Use the plus button next to Year to add a year from the workspace. The shared period controls apply to the matrix, Dashboard, and catch-up summary. Pages such as Comments and Print & Export have their own filters or date fields.”

## Slide 8 — Add and reuse item names

**Show** The item dropdown, editable name field, and **+ Add item** on the same row.

**Say** “To add an item, pick a suggestion for the active lot or type the name yourself. For example, I can choose Ampalaya in Lot 1, or I can type a new vegetable name in the field beside the dropdown. Then I select Add item. Blank and duplicate names are flagged before saving. If an older row has no name, the matrix marks it so it can be corrected. A new or renamed item is saved to Firestore with its catalog entry. In a later month, the same lot can offer that saved name again, including on another device using the same Firebase project.”

## Slide 9 — Enter an order and its delivery schedule

**Show** Unit, item name, unit price, order quantity, date columns, and **+ Add date column**.

**Say** “For each item, set its unit, unit price, and monthly order quantity. Next, choose a delivery date and click Add date column. Enter the proposed quantity and the actual quantity under that date. The date-level proposed amounts drive delivery monitoring. The monthly order quantity is a separate planning field. Each date is unique within a lot. Negative prices and quantities are rejected. If the schedule needs adjustment, the date controls can reorder or delete columns. Deleting a record requires confirmation.”

## Slide 10 — Work in Table view or Card view

**Show** Table view, Card view, the item search, status filters, and freeze switches.

**Say** “Table view is for working across multiple items and dates at once. The table scrolls sideways within its own area. Card view shows one item at a time with Previous and Next buttons and opens by default on narrow screens. The header and pane controls help keep the table readable in supported layouts. Search by item name, then select All, Complete, or Incomplete. Complete includes fully completed and overdelivered items. These filters change which rows you see. The lot totals continue to represent all of its rows.”

## Slide 11 — Copy forward, edit, or export an active lot

**Show** **Copy previous month items** and **Export CSV** in the matrix toolbar.

**Say** “To start from the previous month’s item list, use Copy previous month items. It brings forward the names, units, prices, and order quantities while leaving the new period’s deliveries ready for entry. Confirm carefully if the new month already has rows. Copying replaces the current lot’s rows and can remove existing delivery entries from those rows. A table edit saves to the shared workspace, and the active-lot CSV export downloads the selected lot and month with its date columns and catch-up history.”

## Slide 12 — Record a catch-up delivery

**Show** An item with an outstanding balance, then click **Log Delivery**.

**Say** “Catch-up deliveries are used when food arrives after the scheduled entry. The dialog shows the item and what’s remaining. Enter the actual delivery date, a positive quantity, and the person who received it. Remarks are optional. The record is attached to the original order item, so a late delivery can still reduce the outstanding quantity for that order month. If the quantity exceeds what remains, the app asks for confirmation before recording an overdelivery.”

## Slide 13 — Read the calculated quantities and statuses

**Show** Example of 10 kg proposed, 4 kg scheduled actual, 5 kg catch-up, and 1 kg remaining.

**Say** “Actual delivery combines the scheduled actual entries and catch-up quantities. Undelivered quantity is the proposed amount minus the delivered amount, with a minimum of zero for each item. No proposed quantity and no delivery is Not Scheduled. An order with zero delivered is Pending. Some delivered is Partially Delivered. An exact match is Completed. A delivered quantity above the proposal is Overdelivered. At 100 pesos per kilogram in this example, we have 1,000 pesos proposed, 900 pesos delivered, and 100 pesos undelivered. We keep units separate in quantity reporting, so kilograms and pieces are never presented as one quantity.”

## Slide 14 — Dashboard totals and charts

**Show** The four Dashboard measures, six lot progress bars, and the two charts.

**Say** “The Dashboard turns those records into a monthly overview. The main cards show proposed value, delivered value, undelivered value, and completion by value. Completion measures how much of the proposed value was fulfilled. Excess on one item does not cancel a shortage on another. The lot bars show how each group is doing. The bar chart compares proposed and actual delivery amounts across the six lots. The line chart shows completion across up to six months, ending in the selected month. A month with no proposed value appears as a gap because there is no percentage to calculate. Selecting a lot takes us to its filtered item summary.”

## Slide 15 — Catch-up Logs and Delivery Summary

**Show** The catch-up table first, then scroll to **Item Delivery Summary**.

**Say** “This page has two tables. The first is the catch-up register. It lists the actual date, lot, item, quantity, receiver, and remarks for catch-up deliveries attached to orders in the selected month. The second is the item delivery summary. Here we see unit price, ordered and delivered quantities, delivered value, outstanding quantity and value, and status. Lot subtotals and a month grand total give us context. Use the search, status buttons, or lot dropdown to find a set of records. Clicking an item opens its row in the matrix. The summary can be exported as CSV or printed as a PDF.”

## Slide 16 — Follow up through Comments Center

**Show** A matrix cell comment, then **Comments Center** and its filters.

**Say** “When a delivery needs an explanation, use the plus marker on a matrix cell or right-click the cell to open its discussion. The conversation stays attached to that item or delivery record. Comments Center lets users review discussions across periods and lots. Posted from and Posted to filter on the original comment’s posting date in Manila time, including both dates. Users can also filter by lot, item, author, open or resolved status, and unread state. A thread can be replied to, resolved, reopened, or opened in its source matrix cell. Edit and delete actions follow the author and administrator rules.”

## Slide 17 — Use Notifications to see what changed

**Show** Sidebar badge, Notifications view, and **Mark all read**.

**Say** “Notifications bring attention to new comments, replies, and discussion status changes. The badge shows unread alerts, and an alert opens the relevant discussion. A user can mark items read individually or use Mark all read. Those read markers are stored per browser. The page also shows comments for the current lot. Think of Notifications as the activity feed and Comments Center as the place to search and work through full discussions.”

## Slide 18 — Build a date-range report or export a backup

**Show** **Print & Export**, the lot selector, From and To fields, and the three report buttons.

**Say** “When someone asks for a report covering specific dates, open Print & Export. Choose the lot and set the From and To dates. Both dates are included and the range can cross months. The report lists delivery activity by actual or scheduled date and item, with scheduled actual and catch-up quantities in separate columns. Export CSV creates a spreadsheet-friendly file. Print / Save PDF opens the print dialog for the same report. Export all data is for a wider backup across one year or all years. It supports CSV and JSON. Administrator exports include audit history.”

## Slide 19 — Manage users and review Login History

**Show** An administrator’s **User Management** page, a test pending request, and the Login History tab.

**Say** “Administrators use User Management to review member status, check the last login where recorded, approve pending requests, revoke an account’s access, or restore an eligible account. Login History is available from the same area and can be filtered by account email, access event, and date range. It also has a pending-request panel with accept and reject actions. For an approval confirmation email, use Approve in User Management. That action saves approval and queues the email together. Actual delivery depends on the Trigger Email extension and SMTP configuration. Approving the account and receiving the email are two separate outcomes.”

## Slide 20 — Review changes and maintain measurement units

**Show** **Activity Logs** and **Measurement Units** with an administrator account.

**Say** “Activity Logs help answer who changed what and when. Administrators can filter by date, author, or lot and review recorded values before and after a change. This is separate from Login History, which is about entering and leaving the application. Measurement Units is where administrators add an approved unit for matrix rows. Members use those units while recording orders and deliveries. The Firestore rules enforce the administrator checks for protected reads and unit writes.”

## Slide 21 — How the system is built and deployed

**Show** Browser → Firebase Hosting → Firebase Authentication and Cloud Firestore.

**Say** “The application uses regular HTML, CSS, and JavaScript. Firebase Hosting serves the pages and the pinned Firebase SDK files. Firebase Authentication handles passwords, verification, and sessions. Cloud Firestore holds the actual workspace data. Matrix writes use transactions, so a conflicting edit can be detected and the latest data reloaded rather than silently overwritten. The same transaction can save the matrix update, record the audit change, and update the reusable item catalog. Hosting and Firestore rules are deployed separately. For example, custom names need the published item catalog rules even when the website itself has already been updated.”

## Slide 22 — Demonstration and closing

**Show** Sign in → add a test item → enter a dated order and actual delivery → log a catch-up → review Dashboard → open the summary → export the report.

**Say** “To close, let’s run one example from end to end. I’ll sign in, select the test month and Lot 1, add an item, and record a proposal of 10 kilograms. I’ll enter 4 kilograms as the scheduled actual quantity, then log 5 kilograms when the catch-up arrives. We can now verify 9 kilograms delivered and 1 kilogram remaining in the matrix and delivery summary. The Dashboard reflects the change, and a date-range report shows when each delivery happened. That is the purpose of the system: a traceable record of orders, deliveries, outstanding balances, and the follow-up around them. Thank you.”

## Questions you may be asked

- **Does Google sign-in automatically grant access?** A verified identity still needs administrator recognition or approved membership.
- **Will a catch-up for a December order show in January?** It contributes to the December order’s Dashboard totals. A date-range report can include the January date when the catch-up actually arrived.
- **Can we reuse a custom name next month?** Yes, after the name is successfully saved to the lot catalog in Firebase.
- **Can members see audit records or change measurement units?** The current app and published rules should limit those administrative functions to administrators.
- **What happens if two people edit the same cell?** The transaction checks the earlier value. A conflicting save is rejected and the latest data is reloaded.
- **Why can approval succeed without the email arriving?** The confirmation is queued through User Management. An SMTP sender and the Trigger Email extension are needed to deliver it.
