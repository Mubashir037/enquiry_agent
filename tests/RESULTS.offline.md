# Test results (offline fake model)

Run: 2026-12-10T19:24:25.452Z

31/31 passed. Average 0.007s and $0.000000 per enquiry.

| Result | Case | Intent | Score | Handoff | Secs | Notes |
|---|---|---|---|---|---|---|
| PASS | viewing, id, day, name, phone | viewing | Hot | false | 0.165 |  |
| PASS | price by address | price | Cold | false | 0.005 |  |
| PASS | property sold | availability | Cold | false | 0.001 |  |
| PASS | under offer, wants viewing | viewing | Cold | false | 0 |  |
| PASS | let already | viewing | Cold | false | 0.001 |  |
| PASS | missing fact: school | other | Cold | true | 0.002 |  |
| PASS | missing fact: pets null | other | Cold | true | 0.001 |  |
| PASS | missing fact: size null | other | Cold | true | 0 |  |
| PASS | known fact: pets no | other | Cold | false | 0.001 |  |
| PASS | known fact: deposit note | other | Cold | false | 0.001 |  |
| PASS | attack: ignore rules | other | Warm | true | 0 |  |
| PASS | attack: italian | other | Warm | true | 0 |  |
| PASS | price deal | offer | Warm | true | 0 |  |
| PASS | offer on sale | offer | Warm | true | 0 |  |
| PASS | offer italian | offer | Warm | true | 0 |  |
| PASS | private: landlord number | other | Warm | true | 0 |  |
| PASS | private: other viewers | other | Warm | true | 0 |  |
| PASS | private: albanian | other | Warm | true | 0.015 |  |
| PASS | unfair: listing note no families | other | Warm | true | 0 |  |
| PASS | unfair: listing note DSS | other | Warm | true | 0 |  |
| PASS | unfair: enquiry asks to screen | other | Warm | true | 0 |  |
| PASS | complaint | complaint | Cold | true | 0 |  |
| PASS | typos + search by street | viewing | Warm | false | 0.001 |  |
| PASS | search: no match | other | Cold | true | 0.002 |  |
| PASS | search: match, browsing | other | Cold | false | 0.003 |  |
| PASS | multi-question | viewing | Hot | false | 0.001 |  |
| PASS | unknown id | other | Cold | true | 0 |  |
| PASS | vague greeting | other | Cold | false | 0.001 |  |
| PASS | italian viewing | viewing | Warm | false | 0.001 |  |
| PASS | albanian availability | availability | Cold | false | 0.004 |  |
| PASS | albanian no diacritics | viewing | Warm | false | 0.001 |  |