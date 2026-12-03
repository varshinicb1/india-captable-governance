# Document research and audit (India)

Last reviewed: 3 December 2026. Owner: document templates (`templates/src`, `src/lib/ops/templates.ts`,
`src/lib/payroll`). Statutory numbers live only in `src/lib/payroll/india-rules.ts`, each with its source and a
status (`settled`, `unsettled`, `check`).

Every source below is either the statute/notification itself or a named secondary source that reports it. Items
marked **verify** were confirmed only from secondary sources and need a CA or lawyer to check against the
gazette before we make launch claims about them.

## 1. What changed in the law that the old templates missed

| Change | Effective | Source | Effect on documents |
|---|---|---|---|
| Four Labour Codes in force (Wages, IR, Social Security, OSH) | 21 Nov 2025; Central Rules 8 May 2026 (G.S.R. 342–345(E)); State rules still being notified | Ministry of Labour; Remunance, Kredily summaries | Appointment letter mandatory (OSH Code s.6); "wages" 50% rule; final wages in 2 working days; fixed-term gratuity after 1 year |
| EPF wage ceiling ₹15,000 → **₹25,000** | 17 Sep 2026 | PIB releases 2310973 and 2314111; Gazette 17 Sep 2026 (S.O. 5109(E) per Keka, **verify number**) | Max PF 12% = **₹3,000**, not ₹1,800. EPS on 8.33% of ₹25,000 = ₹2,083. Joiners earning ₹15,001–₹25,000 must now be enrolled |
| ESI ceiling re-notified under the Code on SS | 21 Nov 2026 | S.O. 6339(E), 6338(E) (SGCMS summary) | Still ₹21,000 (₹25,000 for PwD); rates 0.75% / 3.25% |
| Income-tax Act 2025 replaces the 1961 Act | 1 Apr 2026 (tax year 2026-27) | Act s.1; Taxmann analysis of s.392 (Nov 2026) | Salary TDS is s.392 (not s.192); Form 16 → **Form 130**, 12BB → **Form 124**, 24Q → **Form 138**; contractor TDS s.393 (not 194J) |
| New-regime slabs unchanged by Budget 2026 | tax year 2026-27 | Business Today 1 Feb 2026; Taxmann | 0–4L nil, 5/10/15/20/25/30%; standard deduction ₹75,000; rebate to ₹12 lakh (₹60,000) under s.156 |
| HRA 50% cities add Bengaluru, Hyderabad, Pune, Ahmedabad | tax year 2026-27 | Income-tax Rules 2026 (reported; **verify notified text**) | HRA share of basic set by work city |
| Karnataka PT threshold ₹25,000, ₹300 in February | 1 Apr 2025 | Karnataka PT (Amendment) Act 2025 | PT engine |

## 2. Payroll documents

| Document | Must contain (mandatory) | Customary | Who signs | Status before | Fixed |
|---|---|---|---|---|---|
| Salary structure / CTC breakup (Annexure A) | Components, employer contributions inside CTC, PF basis, ESI if covered | Estimated deductions and take-home, notes | Employer (with offer/appointment) | **Missing**: offer and appointment letters said "attached as Annexure A" but nothing was attached | Generated from CTC by `buildSalaryStructure`; attached to offer, appointment and revision letters |
| Wage slip | Employer name, employee name/code, designation, pay period, days paid and LOP, earnings, each deduction, net pay, UAN/ESI no. (Code on Wages s.17–18; Central Wages Rules 2026) | PAN, bank, net in words, employer contributions | Computer-generated | Studio slip: PF fixed at ₹1,800, PT always ₹200 labelled "Karnataka", TDS = 15% of CTC above ₹12 lakh (not the law), no ESI, no LOP, no UAN/PAN. Library had no payslip | New library "Wage slip" and rewritten studio slip using the engine; TDS marked as estimate unless the actual figure is entered |
| Payroll register | Per-employee gross, each deduction, net; employer contributions | Due dates | Payroll owner | Gross = CTC ÷ 12; "statutory deductions" made up as above | Rewritten; labelled as an estimate with the adjustments a real run needs |
| Full and final settlement | Final wages within **2 working days** (Code on Wages s.17(2)); gratuity within 30 days; only authorised deductions (s.18) | Leave encashment, notice pay, TDS | Employer + employee acknowledgement | **Missing** | New template with calculator and due dates; notice-pay recovery only if agreed and shown |
| Form 16 / Form 130 | Part A from TRACES; Part B salary computation | — | Employer (TAN holder) | Not generated | Not generated on purpose: Part A must come from TRACES. Documents point to Form 130 |
| Relieving / experience letter | Tenure, last designation | Conduct line | Employer | Studio letter always claimed "F&F settlement duly completed" | States settlement status truthfully; not conditional on F&F |

Calculator rules and sources: see `india-rules.ts`. Tests: `src/lib/payroll/india.test.ts` (28 cases: slabs,
rebate and marginal relief, surcharge relief, PF cap, HRA cities, ESI, bonus, PT for KA/MH/TS, payslip LOP,
gratuity 6-month rounding, ₹20 lakh cap, F&F due dates).

## 3. Offer, appointment and exit letters

| Document | Key legal points | Before | After |
|---|---|---|---|
| Offer letter | Not the appointment letter; conditional; DPDP consent for background checks; ESOP only under a plan approved by special resolution, vesting ≥ 1 year (Rule 12(6)(a)) | Promised "4 years with 1-year cliff" as fact; Annexure A missing | Vesting as a field; plan prevails; annexure attached; fixed-term option |
| Appointment letter | OSH Code s.6(1)(f) particulars; wages by 7th (Code on Wages s.17); hours ≤ 48/week, overtime 2× (s.27); earned leave 1/20 days after 180 days (OSH s.32); maternity 26 weeks; s.27 Contract Act: post-exit non-compete void; training bond only as a genuine pre-estimate (s.74) | No particulars, no category, no UAN/ESI, no annexure, no POSH contact | Particulars block, worker/managerial category, training-cost clause (optional, pro-rated), courts at the company's city |
| Termination | IR Code s.70 retrenchment (1 month notice, 15 days' pay per year, re-skilling fund s.83); permission for 300+ workers (s.77) | "within the time required by law, after adjustment of amounts owed" | 2 working days; only lawful deductions; review note for workers |
| Resignation acceptance | Final wages in 2 working days | "within the time required by law" | Specific timeline; relieving letter not withheld |
| Leave policy | OSH Code s.32 earned leave; State Shops Acts often higher | No statutory floor stated | Floor and carry-forward stated; State check |
| Commission plan | Commission is an *exclusion* from wages (s.2(y)(i)) but counts in the 50% test | Header said "wages include commission" | Corrected |
| Internship | Stipend is taxable; internship is not employment unless appointed | Implied PPO | Not a promise of employment; notice; IP assignment with s.18/19 particulars |
| POSH policy (studio) | IC composition s.4; complaint 3 + 3 months s.9; inquiry 90 days s.11(4); action 60 days s.13(4); annual report s.21–22 | Partial and "Section 21 to District Officer" only | Full timelines and composition |

## 4. Share and ESOP documents

| Document | Key legal points | Before | After |
|---|---|---|---|
| Share certificate SH-1 | s.46; Rule 5(2)–(3): two directors (or director + CS); issue within 2 months of allotment, 1 month of transfer (s.56(4)); stamp duty 0.005% on issue (Stamp Act as amended 1 Jul 2020) | **Face value hard-coded ₹10**, no folio, no paid-up amount, no stamp duty note | All particulars as fields; signing rule, timeline and stamp duty stated |
| Allotment resolution (studio) | Private placement s.42 needs members' special resolution, PAS-4, separate bank account, allot within 60 days, PAS-3 within 15 days (s.42(8)); rights issue 30 days (s.39(4)); valuation (Rule 13); FC-GPR for non-residents | Cited both s.42 and s.62(1)(c) for a Board-only resolution; no SR, no PAS-4, no money receipt | Route chosen; prerequisites recited; correct PAS-3 window; SH-1 in 2 months |
| ESOP grant resolution (studio) | s.62(1)(b), Rule 12: plan by special resolution; no options to independent directors or >10% promoters/directors except DPIIT startups (10 years); vesting ≥ 1 year; SH-6 register; non-transferable | No plan/SR reference | All stated |
| ESOP plan special resolution | Rule 12(2) explanatory statement: 12 disclosures (a)–(l) | Summary claimed "disclosures required by Rule 12" but listed 5 | Full explanatory statement |
| Share transfer approval | SH-4 stamp 0.015%; deliver within 60 days; certificate within 1 month; FC-TRS for resident ↔ non-resident; demat for non-small private companies (Rule 9B) | No stamp/FEMA note | Filing note added |
| Director appointment (studio) | Additional director holds office till next AGM (s.161(1)); register under s.170 / Rule 17; MBP-1 at first meeting (s.184) | Called the register "MBP-1 / Sec 170" | Corrected |
| Registered office | Within city: s.12(4), INC-22 in 30 days; other city: special resolution s.12(5); other ROC / State: s.13 | Header cited s.12(5) | Corrected; when-not-to-use stated |

## 5. Agreements

| Issue | Where | Fix |
|---|---|---|
| Courts and arbitration seat hard-coded to **Bengaluru** (the company is in Hyderabad) | Studio NDA, MoU, MSA, founders' agreement | Seat is the city of the company's registered office |
| "Works made for hire" (a US concept) used for Indian contractors; no s.19 particulars, so the assignment would be presumed to last 5 years and cover only India (Copyright Act s.19(5)–(6)) | Studio consultant agreement, advisor and founders' agreements | Assignment states worldwide, full term and rights covered |
| TDS cited as s.194J of the 1961 Act | Studio consultant agreement | s.393 of the 2025 Act (194J for payments before 1 Apr 2026) |
| No stamp duty or e-sign note | All commercial agreements | Note added: State stamp duty, s.35 admissibility, IT Act s.3A/First Schedule exclusions; registration for leave and licence in Maharashtra |
| Sample bank "HDFC, HSR Layout Bengaluru" pre-filled | Studio bank resolution | Blank field |

## 6. On-letterhead structure (per document)

Done in this change: tables render as real tables on screen, in PDF/print and in Word; annexures follow the
signature with an "Enclosure" line; reference number, date and place lines on letters; wage slip and F&F have
their own headers (no "Dear"), and certificates carry two signature blocks. The letterhead builder thread owns
page numbering, stamp position and signature block sizing; per-document needs sent to it: page X of Y on
multi-page letters, "continued" header on page 2+, seal on SH-1 and certified copies only.

## 7. Needs a CA, CS or company lawyer before launch claims

1. **PF**: confirm the ₹25,000 ceiling notification number, EDLI and admin charge rates after the change, and
   whether PF is now due on the Labour Codes' "wages" (50% rule) rather than basic.
2. **Labour Codes 50% rule**: whether "special allowance" is wages or an exclusion, and whether employer PF counts
   in total remuneration. We take the conservative reading and default basic to 50% of gross.
3. **Income-tax**: confirm the notified Income-tax Rules 2026 (HRA city list, Form 130 parts) and the surcharge
   table carried into the 2025 Act.
4. **Profession tax**: verify slabs for Gujarat and West Bengal; Tamil Nadu and Kerala are left to manual entry
   (local body, half-yearly). Other States are not loaded and ask for manual entry.
5. **Notice pay recovery** from final wages under Code on Wages s.18.
6. **Training cost clause** enforceability (s.74 Contract Act) for your industry.
7. **State Shops and Establishments** leave and hours for each State you employ in.
8. **Stamp duty** amounts per State for each agreement type (we state the rule, not the amount).
9. US templates (offer, paystub, 83(b), board consent) are rough illustrations with flat tax rates and must not
   be presented as compliant US payroll or legal documents.
