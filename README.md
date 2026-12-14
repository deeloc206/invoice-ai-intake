# AI Invoice Intake

Supplier invoices that arrive by email or land in a Google Drive folder are read by AI, checked, and posted to Xero or QuickBooks Online as draft bills. Duplicates are caught, and anything unusual waits for a person to approve in Slack.

**Live demo:** https://deeloc206.github.io/invoice-ai-intake/ (press **▶ Play the demo** for a 30-second walkthrough, then try it yourself)

> Demo project with sample data (a fictional cafe group and made-up vendors). The live demo reads invoices with an in-browser rules engine, so it works without API keys and nothing leaves your browser. In production the reading step is done by Claude with a fixed JSON schema in the n8n workflow in `n8n/`.

## The problem
Someone opens every supplier email, downloads the PDF, types vendor, dates, lines and VAT into the accounting system, and hopes the same invoice wasn't already entered from the reminder email or the paper scan. It is slow, and double payments slip through.

## What it does
- Watches the accounts inbox (PDF attachments) and a Drive folder for scans
- Reads vendor, tax ID, invoice number, dates, currency, line items, subtotal, tax and total from any layout or language; scanned PDFs work too
- Checks the maths: lines add up, tax matches the rate, subtotal plus tax equals the total, due date after invoice date
- Looks up vendor and invoice number in the invoice log, so a resent invoice or a second scan is never entered twice
- Picks the expense account from rules the client writes in a sheet (keywords to account code)
- Posts a **draft** bill to Xero or QuickBooks Online; bills over an approval limit or with failed checks go to Slack with Approve and Reject buttons
- Logs every document in Google Sheets with its status and reasons, and labels the email as processed

## How it works
```mermaid
flowchart LR
  G[Gmail: PDF attachment] --> R
  D[Drive folder: scan] --> R
  R[Claude reads the PDF<br/>fixed JSON schema] --> V[Checks, account code,<br/>duplicate lookup]
  V -->|Ready| A[(Xero or QuickBooks<br/>draft bill)]
  V -->|Needs review| S[Slack: approve or reject]
  S -->|Approve| A
  V -->|Duplicate / not an invoice| L
  A --> L[(Invoice log in Sheets)]
  S -->|Reject| L
```

## Try the demo
1. Press **Process inbox**: 8 documents, including a reminder that repeats an invoice, a second scan of the same invoice, a freight bill whose total is 20 GBP off, a design bill over the approval limit, and a newsletter.
2. Open any document to see the fields that were read, every check, and the exact Xero or QuickBooks request body.
3. Approve or reject the held bills, change the approval limit, or drop one of the PDFs from `samples/` (or your own text PDF) into **Try your own invoice**.

## Stack
n8n · Gmail · Google Drive · Claude (PDF input, tool use for structured output) · Xero API or QuickBooks Online API · Google Sheets · Slack

## Repository
| Path | What |
|---|---|
| `index.html`, `app.js`, `engine.js`, `guide.js`, `guide.css` | Live demo page with the guided walkthrough (static, GitHub Pages) |
| `samples/` | Two sample invoice PDFs to drop into the demo (one has a wrong total on purpose) |
| `n8n/invoice-intake.json` | The workflow (27 nodes) |
| `n8n/invoice-log-template.csv` | Columns for the `invoice_log` tab |
| `n8n/accounts-template.csv` | Columns for the `accounts` tab: account code, name, keywords, QuickBooks account id |

## Deploy
1. Make a Google Sheet with two tabs, `invoice_log` and `accounts`, using the CSV headers above.
2. n8n environment variables: `COMPANY_NAME`, `INVOICE_SHEET_ID`, `DRIVE_FOLDER_ID`, `ANTHROPIC_MODEL` (the Claude model you use), `APPROVAL_LIMIT`, `BASE_CURRENCY`, `FX_RATES_JSON` (e.g. `{"USD":0.92,"GBP":1.17}`), `ACCOUNTING` (`xero` or `quickbooks`), `XERO_TENANT_ID` or `QBO_REALM_ID`, `SLACK_APPROVALS_CHANNEL`, `GMAIL_PROCESSED_LABEL_ID`, `SUSPENSE_ACCOUNT`.
3. Credentials: Gmail, Google Drive, Google Sheets, Anthropic, Xero or QuickBooks Online (OAuth2), Slack.
4. Import `n8n/invoice-intake.json`, connect the credentials, run it on a few real invoices with the accounting step disabled, then activate.

Notes:
- The workflow reads settings from `$env`. On n8n versions that block environment access in Code nodes, set `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` or move the values into a Set node.
- Bills are created as drafts on purpose, so the bookkeeper stays in control of what gets paid.
- QuickBooks needs the vendor to exist; if it doesn't, the bill goes to review instead of guessing.

The workflow is a template checked for structure and with its validation code tested on sample data. It has not been run end-to-end against live Gmail, Xero, QuickBooks or Slack accounts; connect your own credentials and test before going live.

## License
MIT
