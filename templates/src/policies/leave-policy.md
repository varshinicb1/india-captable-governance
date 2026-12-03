---json
{
  "title": "Leave and holiday policy",
  "summary": "Earned, sick and casual leave, holidays, maternity and paternity leave, and carry-forward rules.",
  "docCategory": "hr",
  "law": "Labour codes · Maternity Benefit (now Code on Social Security, 2020) · State Shops & Establishments Act",
  "tags": [
    "leave",
    "holiday",
    "pto",
    "maternity",
    "paternity",
    "policy"
  ],
  "signing": "company",
  "fields": [
    {
      "key": "earned",
      "label": "Earned / privilege leave per year (days)",
      "type": "number",
      "default": "18"
    },
    {
      "key": "sick",
      "label": "Sick leave per year (days)",
      "type": "number",
      "default": "8"
    },
    {
      "key": "casual",
      "label": "Casual leave per year (days)",
      "type": "number",
      "default": "6"
    },
    {
      "key": "holidays",
      "label": "Public holidays per year",
      "type": "number",
      "default": "10"
    },
    {
      "key": "carryForward",
      "label": "Max earned leave carried forward (days)",
      "type": "number",
      "default": "30"
    },
    {
      "key": "paternity",
      "label": "Paternity leave (days)",
      "type": "number",
      "default": "10"
    },
    {
      "key": "effective",
      "label": "Effective from",
      "type": "date",
      "default": "today"
    }
  ],
  "unsettled": "Under the OSH Code (in force 21 Nov 2025) leave is earned after 180 days of work, at one day per 20 days, with carry-forward up to 30 days; State Shops and Establishments Acts still apply to shops and offices and often give more (Karnataka 18 days, Telangana 15 days). States are still notifying rules, so check your State.",
  "review": "Check the earned, casual and sick leave numbers against your State's Shops and Establishments Act before adopting."
}
---
**LEAVE AND HOLIDAY POLICY**

Effective from {{effective|date}}. Applies to all employees of {{company.name}}. Where a law or State rule gives a better benefit, the law prevails.

**1. Earned leave.** {{earned}} days a year, accrued monthly and pro-rated for joiners, and never less than one day for every 20 days worked once you have worked 180 days in a calendar year (OSH Code, 2020, s.32) or the higher number in the Shops and Establishments Act of your State. Apply at least a week in advance for planned leave. Up to {{carryForward}} days (not less than 30 where the OSH Code applies) may be carried forward to the next year. Leave you applied for and were refused is encashed at the end of the year, and unused earned leave is encashed on exit.

**2. Sick leave.** {{sick}} days a year. A medical certificate is needed for more than 2 consecutive days. Sick leave is not carried forward or encashed.

**3. Casual leave.** {{casual}} days a year for personal matters, not more than 3 days at a time.

**4. Public holidays.** {{holidays}} holidays a year, including the national holidays (Republic Day, Independence Day, Gandhi Jayanti), published at the start of each calendar year for each office location.

**5. Maternity leave.** 26 weeks of paid leave for the first two children (12 weeks thereafter), 12 weeks for adopting or commissioning mothers of a child below 3 months, and other benefits as required by law, including nursing breaks and the option to work from home where the nature of work allows.

**6. Paternity leave.** {{paternity}} working days of paid leave within 3 months of the birth or adoption of a child.

**7. Bereavement leave.** Up to 5 working days on the death of an immediate family member.

**8. Leave without pay.** May be granted at the manager's discretion after paid leave is used up.

**9. Approval.** All leave is subject to approval in the leave system. Absence without approval for more than 8 consecutive days may be treated as abandonment of employment after notice.

{{> company-sign}}
