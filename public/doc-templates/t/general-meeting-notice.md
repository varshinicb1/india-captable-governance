---json
{"title":"Notice of general meeting (EGM / AGM)","summary":"Notice to shareholders with agenda, proxy note and explanatory statement under s.102.","docCategory":"cs","law":"Companies Act, 2013 · ss.96, 100, 101, 102, 105 · Secretarial Standard SS-2","tags":["egm","agm","notice","general meeting","explanatory statement"],"popular":true,"signing":"company","fields":[{"key":"meetingType","label":"Meeting","type":"select","options":["Extra-ordinary General Meeting","Annual General Meeting"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM"},{"key":"meetingPlace","label":"Venue","default":"=company.address"},{"key":"ordinary","label":"Ordinary business (AGM)","type":"textarea","showIf":"meetingType=Annual General Meeting","default":"To receive, consider and adopt the audited financial statements for the year ended 31 March 2026, together with the reports of the Board and the Auditors.\nTo appoint a director in place of a director who retires by rotation and, being eligible, offers themselves for re-appointment."},{"key":"special","label":"Special business (each item with resolution type)","type":"textarea","placeholder":"Increase in authorised share capital (ordinary resolution)\nAlteration of Articles of Association (special resolution)"},{"key":"explanatory","label":"Explanatory statement for special business","type":"textarea","placeholder":"Why each item is proposed, its effect, and whether any director is interested"},{"key":"vcLink","label":"Video conference link (optional)","advanced":true}],"id":"general-meeting-notice","shelf":"meetings"}
---
**NOTICE OF {{meetingType|upper}}**

Notice is hereby given that the {{meetingType}} of the members of {{company.name}} (CIN {{company.cin}}) will be held on **{{meetingDate|date}} at {{meetingTime}}** at {{meetingPlace}}{{#if vcLink}}, and through video conferencing at {{vcLink}}{{/if}}, to transact the following business:
{{#if ordinary}}
**Ordinary business**
{{ordinary|list}}
{{/if}}{{#if special}}
**Special business**
{{special|list}}
{{/if}}
By order of the Board
For **{{company.name}}**

[[sign:{{signatory.name}}|{{signatory.title}}{{#if signatory.din}} · DIN {{signatory.din}}{{/if}}]]

Place: {{company.city}}
Date: {{today|date}}

**Notes**
1. A member entitled to attend and vote is entitled to appoint a proxy to attend and vote instead of themselves, and the proxy need not be a member. Proxies, to be effective, must be received at the registered office at least 48 hours before the meeting, in Form MGT-11.
2. A corporate member should send a certified copy of the board resolution authorising its representative under Section 113.
3. The explanatory statement under Section 102 for the special business is annexed.
4. Relevant documents are open for inspection at the registered office on all working days during business hours up to the date of the meeting.
5. {{#if meetingType == "Annual General Meeting"}}The meeting is called with at least 21 clear days' notice, or on shorter notice with the consent of at least 95% of the members entitled to vote, under Section 101(1).{{else}}The meeting is called with at least 21 clear days' notice, or on shorter notice with the consent of the majority in number and 95% of the paid-up share capital of the members entitled to vote, under Section 101(1).{{/if}}
{{#if explanatory}}
**EXPLANATORY STATEMENT UNDER SECTION 102 OF THE COMPANIES ACT, 2013**

{{explanatory}}

None of the directors, key managerial personnel or their relatives is concerned or interested in the above business, except to the extent of their shareholding, unless stated otherwise.
{{/if}}
