# Moamalat UAT spec excerpt (owner paste, 2026-11-26)

Only sections 3.5 and 4 were supplied. The sibling operations, the filter schema and the add-reply / work-item replacements are NOT in this excerpt: ask the owner for the full document. The ID token in the original paste was a real user's token; it is replaced here by `<ID_TOKEN>`.

## 3.5 GetInboxItems
`POST https://api-nonprod.sera.gov.sa/moamalat/v1/GetInboxItems` (UAT)

Request (types as in the sample):
```json
{
  "token": "<ID_TOKEN>",
  "lastRecord": "string",
  "confidentiality": 0,
  "urgencyLevel": 0,
  "importanceLevel": 0,
  "forwardingAction": 0,
  "correspondenceTypeId": 0,
  "forwardingDate": 0,
  "creationDate": 0,
  "isRead": true,
  "displayNumber": "string",
  "searchText": "string",
  "filters": [ { "filterTypeId": 0, "predefined": true } ]
}
```
`token` is the signed-in user's Entra ID token (v2.0: claims aud, iss, iat, nbf, exp, email, name, oid, preferred_username, sid, sub, tid).

Response (sample, one item):
```json
{
  "statusCode": 200,
  "message": "SUCCESS",
  "data": {
    "pageSize": 50, "totalCount": 1, "currentCount": 1, "lastRecord": null,
    "inbox": [ {
      "wobNumber": "C83AF23B97631C459DC7888E105BE1DA", "queueName": "Inbox", "publicInboxDepID": null,
      "correspondenceId": 233407, "correspondenceTypeId": 3, "displayNumber": "1/01/47001086", "subject": "...",
      "createdByDepartment": 10, "ownerDepartmentId": 0, "sentByDepartment": 10,
      "externalUnitId": -1, "externalUnitName": "", "date": "1447/09/06", "dateG": "2026/02/23 10:30",
      "externalDateG": "0", "externalDateH": "0", "forwardingDate": "1447/09/06", "forwardingDateG": "2026/02/23 10:34",
      "read": true, "hasFollowUp": false, "achievementFollowupId": 0, "isFollowupOutgoing": true,
      "followUpRemainingDays": 0, "followUpRemainingHours": 0, "followUpRemainingPercentage": 0.0,
      "locked": false, "lockedBy": null, "lockedBySameUser": false, "itemType": 3,
      "confidentiality": 0, "urgencyLevel": 0, "importanceLevel": 0, "forwardingAction": 1,
      "forwardingId": 1390794, "forwardingDetailId": 4556212, "readEmployeeId": null, "readEmployeeName": null,
      "canOpenCorrespondence": true, "creationType": 0, "ccstep": false, "readResponseItem": false
    } ]
  }
}
```

## 4 OAuth token
`POST https://api-nonprod.sera.gov.sa/auth/token` (UAT)
- Source system receives Client_Id and Client_Secret from SERA.
- Client_Id and Client_Secret go as HTTP Basic authorization in the header.
- `grant_type=client_credentials`; content type `application/x-www-form-urlencoded`.
