# Requirements Document

## Introduction

LedgerFlow is a loan collection management system built with Next.js and Supabase, designed for Indian microfinance operations. Finance managers use it to import daily WhatsApp collection reports from field agents, match parsed entries to borrowers/loans, track payments, manage loan lifecycles, and generate reports. This document specifies the full implementation requirements across seven phases: Import Pipeline fixes, AI Parser improvements, Loan Calculator, Detail Views, Settings, Analytics, and Audit Trail.

## Glossary

- **Import_Pipeline**: The system module responsible for parsing WhatsApp messages, matching entries to loans, and committing collection records to the database.
- **WhatsApp_Parser**: The regex-based parser that extracts structured collection data (route number, borrower name, amount, payment method) from raw WhatsApp text messages.
- **AI_Parser**: The OpenRouter-powered parser that uses LLM structured output to extract collection data as a fallback or alternative to the regex parser.
- **Matcher**: The algorithm that correlates parsed collection lines to existing borrower/loan records using route number and fuzzy name matching.
- **Borrower**: A person who has taken one or more loans and makes daily/periodic repayments through a collection agent.
- **Agent**: A field collection agent who visits borrowers daily, collects payments, and sends WhatsApp summary messages to the finance manager.
- **Loan**: A financial account linking a borrower to a principal amount, repayment schedule, and current balance.
- **Route_Number**: A unique sequential number assigned to each active loan within an agent's collection route, used as the primary matching key in WhatsApp messages.
- **Confidence_Score**: A numeric value (0–100) indicating how certain the Matcher is that a parsed line corresponds to a specific loan/borrower.
- **Import_Row**: A single parsed line from a WhatsApp message representing one borrower's collection entry.
- **Daily_Report**: A committed summary of an agent's collections for a specific date, including cash/GPay totals and pending counts.
- **Pending_Alert**: A system-generated notification about anomalies such as missed payments, large balances, or low collection rates.
- **Audit_Log**: An immutable record of critical data mutations (loan merges, import commits, loan closures) for accountability.
- **Borrower_Alias**: An alternative spelling or short name stored for a borrower to improve fuzzy matching accuracy.
- **Outstanding_Balance_Note**: A parenthetical annotation in WhatsApp messages like "(rs.30,000)" indicating the borrower's remaining loan balance, distinct from the collection amount.
- **System_Settings**: A key-value configuration store controlling application defaults (interest rates, tenure, alert thresholds).
- **Loan_Calculator**: A utility that computes total payable amount and daily installment from principal, tenure, and interest rate inputs.
- **Sidebar_Navigation**: The persistent left-side navigation component providing access to all application pages.
- **Dashboard**: The main landing page displaying KPI cards, collection trends, and agent performance summaries.

## Requirements

### Requirement 1: Agent Dropdown Population on Import Page

**User Story:** As a finance manager, I want the agent dropdown on the import page to display all active agents, so that I can select the correct agent for manual assignment.

#### Acceptance Criteria

1. WHEN the Import page loads, THE Import_Pipeline SHALL fetch all active agents from the database and populate the agent dropdown.
2. WHEN the WhatsApp message header contains an agent alias, THE Import_Pipeline SHALL auto-select the matching agent in the dropdown without requiring manual selection.
3. IF no agents exist in the database, THEN THE Import_Pipeline SHALL display an informational message indicating no agents are configured.

---

### Requirement 2: Save Draft Without Agent Selection

**User Story:** As a finance manager, I want to save a draft import without manually selecting an agent, so that the system auto-detects the agent from the message header.

#### Acceptance Criteria

1. WHEN a WhatsApp message is parsed and the header contains an agent alias, THE Import_Pipeline SHALL auto-match the agent from the header and use that agent for the draft save.
2. WHEN the Save Draft action is triggered, THE Import_Pipeline SHALL persist the import record with status "pending" and all parsed rows to the database.
3. IF the message header does not contain a recognizable agent alias and no agent is manually selected, THEN THE Import_Pipeline SHALL display a validation error requesting agent selection.

---

### Requirement 3: Resume Draft Import Flow

**User Story:** As a finance manager, I want to resume a previously saved draft import, so that I can continue reviewing and committing it without re-pasting the message.

#### Acceptance Criteria

1. WHEN the Import page loads, THE Import_Pipeline SHALL check for existing draft imports (status "pending" or "reviewing") and display a banner listing resumable drafts.
2. WHEN the finance manager selects a draft to resume, THE Import_Pipeline SHALL reload all saved import rows with their match states and display them in the verification table.
3. THE Import_Pipeline SHALL display the draft's original report date, agent name, and row count in the resume banner.
4. WHEN a draft is resumed, THE Import_Pipeline SHALL allow the finance manager to re-run matching against current loan data.

---

### Requirement 4: WhatsApp Parser Outstanding Balance Handling

**User Story:** As a finance manager, I want the parser to correctly identify "(rs.X,XXX)" annotations as outstanding balance notes rather than collection amounts, so that collection totals are accurate.

#### Acceptance Criteria

1. WHEN a parsed line contains a parenthetical amount in the format "(rs.X,XXX)" or "(rs.XXXXX)", THE WhatsApp_Parser SHALL treat the value as an Outstanding_Balance_Note and set the collection amount to zero.
2. WHEN a line contains "(rs.X,XXX)" and no explicit amount after the "=" sign, THE WhatsApp_Parser SHALL mark the entry as pending (isPending = true).
3. THE WhatsApp_Parser SHALL store the outstanding balance note value in a separate field for display purposes.

---

### Requirement 5: WhatsApp Parser Emoji Flag Detection

**User Story:** As a finance manager, I want the parser to interpret emoji flags in WhatsApp messages correctly, so that pending and collected statuses are accurately determined.

#### Acceptance Criteria

1. WHEN a parsed line ends with the 🛑 emoji, THE WhatsApp_Parser SHALL mark the entry as pending regardless of any amount present.
2. WHEN a parsed line ends with the ✅ emoji, THE WhatsApp_Parser SHALL mark the entry as collected.
3. WHEN a parsed line ends with the ⚠️ emoji, THE WhatsApp_Parser SHALL mark the entry with a warning flag for manual review.
4. THE WhatsApp_Parser SHALL strip all emoji characters from the borrower name before storing.

---

### Requirement 6: AI Parser Accuracy for Regional Names

**User Story:** As a finance manager, I want the AI parser to correctly handle Tamil and Malayalam borrower names with varied transliterations, so that name extraction is accurate.

#### Acceptance Criteria

1. WHEN a WhatsApp message contains Tamil or Malayalam names, THE AI_Parser SHALL extract the full name preserving original spelling without truncation.
2. WHEN the AI_Parser encounters names with common transliteration variants (e.g., "Sabin" vs "Sabhin", "Haseena" vs "Hasina"), THE AI_Parser SHALL preserve the exact spelling from the source message.
3. IF the AI_Parser fails to produce valid structured output, THEN THE Import_Pipeline SHALL fall back to the regex-based WhatsApp_Parser and log the failure reason.

---

### Requirement 7: Enhanced Matcher Algorithm

**User Story:** As a finance manager, I want the borrower matching algorithm to use phonetic matching and alias weighting, so that match accuracy improves for names with spelling variations.

#### Acceptance Criteria

1. THE Matcher SHALL implement Soundex or phonetic matching as a secondary scoring factor when Levenshtein similarity is below 80%.
2. WHEN a parsed name matches a Borrower_Alias exactly (case-insensitive), THE Matcher SHALL assign a Confidence_Score of 95.
3. THE Matcher SHALL apply token-set ratio comparison (matching individual name tokens regardless of order) when full-string similarity is below 70%.
4. THE Matcher SHALL normalize transliteration variants (e.g., "th" vs "t", "sh" vs "s") before computing similarity scores.
5. WHEN route number matches and name similarity exceeds 60%, THE Matcher SHALL assign a minimum Confidence_Score of 80.

---

### Requirement 8: Confidence Feedback Loop

**User Story:** As a finance manager, I want to teach the system correct borrower matches by recording corrections as aliases, so that future imports match more accurately.

#### Acceptance Criteria

1. WHEN the finance manager manually corrects a borrower match on the verification table, THE Import_Pipeline SHALL offer to save the parsed name as a new Borrower_Alias for the selected borrower.
2. WHEN the finance manager confirms alias creation, THE Import_Pipeline SHALL insert the alias into the borrower_aliases table.
3. WHEN a "Teach the AI" action is triggered, THE Import_Pipeline SHALL record the correction and apply it to subsequent matching operations within the same session.
4. THE Import_Pipeline SHALL prevent duplicate alias creation for the same borrower (case-insensitive comparison).

---

### Requirement 9: Loan Calculator Logic

**User Story:** As a finance manager, I want a loan calculator that computes total payable and daily installment from principal, tenure, and interest rate, so that I can create loans with accurate financial terms.

#### Acceptance Criteria

1. THE Loan_Calculator SHALL compute Total Payable using the formula: Total_Payable = Principal + (Principal × Rate × Tenure / 36500).
2. THE Loan_Calculator SHALL compute Daily Installment using the formula: Daily_Installment = Total_Payable / Tenure.
3. WHEN any input (principal, tenure, or rate) changes, THE Loan_Calculator SHALL update the computed values within the same render cycle.
4. THE Loan_Calculator SHALL round Daily Installment to the nearest whole number (₹1 precision).
5. THE Loan_Calculator SHALL validate that principal is between the system-configured minimum (₹5,000) and maximum (₹5,00,000) loan amounts.
6. FOR ALL valid inputs, computing Total_Payable and then deriving Daily_Installment SHALL satisfy: Daily_Installment × Tenure equals Total_Payable (within ₹1 rounding tolerance).

---

### Requirement 10: Create Borrower Page

**User Story:** As a finance manager, I want a dedicated page to create new borrowers with their details and aliases, so that I can onboard new customers into the system.

#### Acceptance Criteria

1. THE Import_Pipeline SHALL provide a Create Borrower page at the route /borrowers/new.
2. WHEN the finance manager submits the borrower form with valid data (name, agent, optional phone and address), THE Import_Pipeline SHALL create the borrower record and associated aliases in the database.
3. WHEN the borrower is created successfully, THE Import_Pipeline SHALL redirect to the borrower detail page.
4. IF the form submission fails validation, THEN THE Import_Pipeline SHALL display field-level error messages without losing entered data.
5. THE Import_Pipeline SHALL allow adding up to 10 aliases during borrower creation.

---

### Requirement 11: Create Loan Flow

**User Story:** As a finance manager, I want to create a new loan for an existing borrower with calculator-assisted financial terms, so that the loan is set up with correct installment amounts.

#### Acceptance Criteria

1. WHEN the finance manager navigates to a borrower's detail page, THE Import_Pipeline SHALL display a "Create Loan" action that opens the loan creation form.
2. THE Import_Pipeline SHALL embed the Loan_Calculator component within the loan creation form to compute total payable and daily installment.
3. WHEN the loan form is submitted with valid data, THE Import_Pipeline SHALL create the loan record with status "ACTIVE" and set current_balance equal to opening_balance.
4. IF the specified route number is already assigned to another active loan for the same agent, THEN THE Import_Pipeline SHALL display an error and prevent creation.
5. WHEN a loan is created successfully, THE Import_Pipeline SHALL redirect to the loan detail page.

---

### Requirement 12: Borrower Detail Page

**User Story:** As a finance manager, I want a borrower detail page showing their profile, loan summary, and collection timeline, so that I can review a borrower's complete history.

#### Acceptance Criteria

1. THE Import_Pipeline SHALL provide a Borrower Detail page at the route /borrowers/[id].
2. THE Import_Pipeline SHALL display the borrower's name, phone, address, assigned agent, and list of aliases in a header section.
3. THE Import_Pipeline SHALL display a loan summary showing all loans (active and closed) with their current balance, status, and route number.
4. THE Import_Pipeline SHALL display a collection timeline showing the most recent 50 collection entries with date, amount, and payment method.
5. WHEN the finance manager clicks an action button, THE Import_Pipeline SHALL provide options to edit borrower details, create a new loan, or manage aliases.

---

### Requirement 13: Loan Detail Page

**User Story:** As a finance manager, I want a loan detail page showing financial summary, collection history, and lifecycle actions, so that I can manage individual loans effectively.

#### Acceptance Criteria

1. THE Import_Pipeline SHALL provide a Loan Detail page at the route /loans/[id].
2. THE Import_Pipeline SHALL display the loan's financial summary: principal, total payable, daily installment, current balance, start date, and status.
3. THE Import_Pipeline SHALL display the complete collection history for the loan with date, amount, payment method, and balance-after values.
4. WHEN the finance manager triggers the "Merge Loan" action, THE Import_Pipeline SHALL display a form to select a target loan and optional top-up amount.
5. WHEN the finance manager triggers the "Close Loan" action, THE Import_Pipeline SHALL confirm the action and close the loan with zero balance and optional remarks.
6. THE Import_Pipeline SHALL display a progress indicator showing percentage of total payable that has been collected.

---

### Requirement 14: Alerts Management Page

**User Story:** As a finance manager, I want an alerts page to view, filter, and resolve system-generated alerts, so that I can act on anomalies promptly.

#### Acceptance Criteria

1. THE Import_Pipeline SHALL provide an Alerts Management page at the route /alerts.
2. THE Import_Pipeline SHALL display all pending alerts sorted by severity (critical first) with type, message, borrower name, and creation date.
3. WHEN the finance manager applies a severity filter, THE Import_Pipeline SHALL display only alerts matching the selected severity levels.
4. WHEN the finance manager resolves an alert, THE Import_Pipeline SHALL mark it as resolved with the current user and timestamp.
5. WHEN the finance manager selects multiple alerts, THE Import_Pipeline SHALL provide a batch resolve action to resolve all selected alerts simultaneously.
6. THE Import_Pipeline SHALL provide a toggle to show resolved alerts alongside open alerts.

---

### Requirement 15: Reports Detail Page

**User Story:** As a finance manager, I want a report detail page for a specific date showing per-agent collection totals and payment method breakdown, so that I can review daily performance.

#### Acceptance Criteria

1. THE Import_Pipeline SHALL provide a Reports Detail page at the route /reports/[date].
2. THE Import_Pipeline SHALL display per-agent totals including total collected, cash amount, GPay amount, fuel expense, and net cash balance.
3. THE Import_Pipeline SHALL display collected count and pending count per agent.
4. THE Import_Pipeline SHALL compute and display a grand total row summing all agents' figures.
5. WHEN no reports exist for the selected date, THE Import_Pipeline SHALL display an informational message indicating no data is available.

---

### Requirement 16: Sidebar Navigation Update

**User Story:** As a finance manager, I want the sidebar navigation to include links to Loans, Alerts, and Import History pages, so that I can access all system features from the main navigation.

#### Acceptance Criteria

1. THE Sidebar_Navigation SHALL include navigation links for: Dashboard, Import, Borrowers, Loans, Agents, Alerts, Reports, Import History, and Settings.
2. THE Sidebar_Navigation SHALL visually indicate the currently active page.
3. THE Sidebar_Navigation SHALL display an unread alert count badge next to the Alerts link when unresolved alerts exist.

---

### Requirement 17: Settings Page Rebuild

**User Story:** As a finance manager, I want a comprehensive settings page with sections for general configuration, loan defaults, agent management, alert rules, user management, and AI model settings, so that I can configure the system without database access.

#### Acceptance Criteria

1. THE Import_Pipeline SHALL provide a Settings page at /settings with tabbed sections: General, Loan Defaults, Agent Management, Alert Rules, User Management, and AI Model Settings.
2. WHEN the finance manager updates a setting value and saves, THE Import_Pipeline SHALL persist the change to the system_settings table.
3. THE Import_Pipeline SHALL display current values for all configurable settings: default interest rate, default tenure, late fee percentage, grace period, max/min loan amounts, alert thresholds, and session timeout.
4. THE Import_Pipeline SHALL provide an Agent Management section to create, edit, and deactivate agents.
5. THE Import_Pipeline SHALL provide a User Management section to invite new users with role assignment.
6. IF a setting value fails validation (e.g., negative interest rate), THEN THE Import_Pipeline SHALL display a validation error and prevent saving.

---

### Requirement 18: Dashboard Charts and Analytics

**User Story:** As a finance manager, I want dashboard charts showing collection trends, agent performance, and portfolio health, so that I can monitor business performance at a glance.

#### Acceptance Criteria

1. THE Dashboard SHALL display a collection trend chart showing daily total collections for the past 30 days.
2. THE Dashboard SHALL display an agent performance comparison chart showing each agent's collection totals for the current week.
3. THE Dashboard SHALL display a portfolio health indicator showing the ratio of on-track loans to total active loans.
4. THE Dashboard SHALL display a week-over-week comparison showing percentage change in total collections.
5. THE Dashboard SHALL display a "Top Pending Borrowers" list showing the 5 borrowers with the highest number of consecutive pending days.

---

### Requirement 19: Monthly Reports with Export

**User Story:** As a finance manager, I want a monthly reports page with export capability, so that I can generate and download periodic financial summaries.

#### Acceptance Criteria

1. THE Import_Pipeline SHALL provide a Monthly Reports page accessible from the Reports section.
2. THE Import_Pipeline SHALL display monthly aggregates: total collected, total pending, agent-wise breakdown, and collection rate percentage.
3. WHEN the finance manager selects a month and triggers export, THE Import_Pipeline SHALL generate a downloadable file (CSV or Excel) containing the monthly report data.
4. THE Import_Pipeline SHALL allow filtering monthly reports by agent.

---

### Requirement 20: Import History Page

**User Story:** As a finance manager, I want an import history page showing all past imports with their status and summary, so that I can track and audit import operations.

#### Acceptance Criteria

1. THE Import_Pipeline SHALL provide an Import History page at the route /import/history.
2. THE Import_Pipeline SHALL display all imports sorted by date (newest first) with columns: date, agent, status, total rows, matched rows, total amount, and creation timestamp.
3. WHEN the finance manager clicks an import entry, THE Import_Pipeline SHALL navigate to a detail view showing all import rows with their match results.
4. THE Import_Pipeline SHALL allow filtering imports by status (pending, reviewing, committed, failed) and by agent.
5. THE Import_Pipeline SHALL allow filtering imports by date range.

---

### Requirement 21: Audit Log Viewer

**User Story:** As a finance manager, I want an audit log viewer showing all critical system mutations, so that I can review who changed what and when for accountability.

#### Acceptance Criteria

1. THE Import_Pipeline SHALL provide an Audit Log Viewer at the route /settings/audit.
2. THE Import_Pipeline SHALL display audit entries with: timestamp, user name, action type, affected table, record ID, and a summary of changes.
3. THE Import_Pipeline SHALL allow filtering audit logs by action type (MERGE_LOAN, COMMIT_IMPORT, CLOSE_LOAN).
4. THE Import_Pipeline SHALL allow filtering audit logs by user and by date range.
5. THE Import_Pipeline SHALL display old and new data values in a diff-style format when the finance manager expands an audit entry.

---

### Requirement 22: WhatsApp Parser Round-Trip Integrity

**User Story:** As a developer, I want to verify that the WhatsApp parser correctly round-trips parsed data, so that no information is lost or corrupted during parsing.

#### Acceptance Criteria

1. FOR ALL valid WhatsApp collection messages, parsing the message SHALL produce a report where every collection line has a non-empty borrower name.
2. FOR ALL parsed reports, the sum of individual line amounts (excluding pending entries) SHALL equal the computed totalCollected value.
3. FOR ALL parsed lines with an explicit amount after "=", THE WhatsApp_Parser SHALL produce isPending = false and amount greater than zero.
4. FOR ALL parsed lines with "=" but no amount, THE WhatsApp_Parser SHALL produce isPending = true and amount equal to zero.

---

### Requirement 23: Matcher Confidence Score Consistency

**User Story:** As a developer, I want the matcher confidence scoring to be consistent and predictable, so that the verification UI can reliably color-code match quality.

#### Acceptance Criteria

1. FOR ALL match operations where route number matches an active loan, THE Matcher SHALL produce a Confidence_Score of at least 70.
2. FOR ALL match operations where an exact alias match exists (case-insensitive), THE Matcher SHALL produce a Confidence_Score of at least 95.
3. FOR ALL match operations, THE Matcher SHALL produce a Confidence_Score between 0 and 100 inclusive.
4. FOR ALL match operations where no loan is found, THE Matcher SHALL produce a Confidence_Score of 0 and status "unmatched".

---

### Requirement 24: Loan Calculator Arithmetic Correctness

**User Story:** As a developer, I want the loan calculator to produce mathematically correct results for all valid inputs, so that loan terms are always accurate.

#### Acceptance Criteria

1. FOR ALL valid principal (5000–500000), tenure (1–365 days), and rate (1–100%) combinations, THE Loan_Calculator SHALL produce Total_Payable greater than or equal to Principal.
2. FOR ALL valid inputs, THE Loan_Calculator SHALL produce Daily_Installment such that Daily_Installment × Tenure is within ₹1 of Total_Payable.
3. FOR ALL valid inputs where rate is 0%, THE Loan_Calculator SHALL produce Total_Payable equal to Principal.
4. THE Loan_Calculator SHALL reject inputs where principal is zero or negative, tenure is zero or negative, or rate is negative.
