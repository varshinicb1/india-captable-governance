---json
{"title":"Minutes of general meeting","summary":"Record an EGM or AGM: members present, quorum, resolutions and voting.","docCategory":"cs","law":"Companies Act, 2013 · ss.103, 118 · Secretarial Standard SS-2","tags":["minutes","egm","agm","general meeting"],"signing":"company","fields":[{"key":"meetingType","label":"Meeting","type":"select","options":["Extra-ordinary General Meeting","Annual General Meeting"]},{"key":"meetingDate","label":"Date","type":"date","default":"today","required":true},{"key":"meetingTime","label":"Time","default":"11:00 AM"},{"key":"meetingPlace","label":"Venue","default":"=company.address"},{"key":"chair","label":"Chairperson","type":"person","roles":["director"],"default":"=boardChair"},{"key":"membersPresent","label":"Members present in person (number)","type":"number","default":"2"},{"key":"proxies","label":"Members present by proxy (number)","type":"number","default":"0"},{"key":"directorsPresent","label":"Directors present","type":"textarea","default":"=directors"},{"key":"resolutions","label":"Resolutions passed (title: type, result)","type":"textarea","required":true,"placeholder":"Increase in authorised share capital: ordinary resolution, passed unanimously by show of hands"},{"key":"endTime","label":"Ended at","default":"12:00 PM"}],"id":"general-meeting-minutes","shelf":"meetings"}
---
MINUTES OF THE {{meetingType|upper}} OF THE MEMBERS OF {{company.name|upper}} HELD ON {{meetingDate|date|upper}} AT {{meetingTime}} AT {{meetingPlace|upper}}

**Members present:** {{membersPresent}} in person{{#if proxies}} and {{proxies}} by proxy{{/if}}.

**Directors present:**
{{directorsPresent|bullets}}

**Chairperson:** {{chair}} took the chair. The requisite quorum under Section 103 of the Companies Act, 2013 being present, the Chairperson called the meeting to order. The notice convening the meeting was taken as read with the consent of the members present. The registers and documents required to be kept open for inspection were available.

**Business transacted**
{{resolutions|list}}

The text of each resolution as passed is as set out in the notice of the meeting, which forms part of these minutes.

There being no other business, the meeting concluded at {{endTime}} with a vote of thanks to the Chair.

______________________________
{{chair}}
Chairperson

Date of signing: ______________   Place: {{company.city}}
