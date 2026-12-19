# Private custom-search intake v2

The public website can calculate a shortlist from anonymous, rights-approved media listings without access to private property or renter records. No household composition, conviction, credit, or rental-history field is used for automatic ranking or exclusion. Those optional answers are sent only after explicit consent and a capability check.

The private Apps Script deployment must be updated separately. The checked-in legacy backend did not contain the current frontend's publicSubmitCustomSearch handler, so **do not replace an independently updated live script with the older entire checked-in file**.

1. Create a dedicated Google spreadsheet which is not shared publicly and is accessible only to the authorized agent/team. In the *existing deployed Apps Script project* add CustomSearchIntakeV2.gs.
2. In Apps Script properties set LOCATOR_CUSTOM_SEARCH_PRIVATE_SHEET_ID to that restricted spreadsheet's ID. Run setupPrivateCustomSearchIntake manually as owner. Confirm sharing/access separately.
3. Set LOCATOR_CUSTOM_SEARCH_TURNSTILE_SECRET to the private Cloudflare Turnstile secret corresponding to the existing website site key. Keep it in script properties; never put it in Git or client JavaScript. Verification accepts only avreyanderson.com and www.avreyanderson.com.
4. Merge three dispatch edits into the current deployed code:
   * In locatorIsPublicReadAction_, include publicCustomSearchCapabilities and publicCustomSearchStatus.
   * In locatorIsPublicPostAction_, include publicSubmitCustomSearchV2 (preserve all existing actions).
   * In locatorDispatchPublicAction_, add:
     ```js
     case "publicCustomSearchCapabilities": return locatorCustomSearchCapabilities_();
     case "publicCustomSearchStatus": return locatorCustomSearchStatus_(request.submissionId);
     case "publicSubmitCustomSearchV2": return locatorSubmitCustomSearchV2_(request);
     ```
   If the live routing differs, merge equivalent GET/POST routes. Never expose the private spreadsheet, raw intake or details through a public read endpoint.
5. Update the existing web app deployment (not a new URL unless updating the site config). Verify the public capability response reports secureIntake:true. Perform one authorized test submission with fictional details and consent on; verify the dedicated sheet. Test consent off leaves OptionalDetailsJSON empty. Remove the test row only after review.
6. Review retention and access controls for this data before taking real detailed answers. The new endpoint only stores a request for agent review: it never sends guest cards, emails private details, runs a credit check or decides eligibility.

The site retains the legacy basic-contact request if v2 is unavailable, and explicitly tells renters that detailed answers are not transmitted. If the legacy endpoint is also unavailable, results remain visible and users are told delivery could not be confirmed. Confirm the deployed legacy route separately.
