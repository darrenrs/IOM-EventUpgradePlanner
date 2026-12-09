/* Build sharing (Share tab): sends only the build code to a Google Form, in the background.
   formId:    the long id in the form's link, https://docs.google.com/forms/d/e/FORM_ID/viewform
   codeEntry: the entry id of the paragraph question for the code, e.g. entry.123456789
              (Form menu → Get pre-filled link → type anything → Get link → copy the entry.NNN part).
   Leave formId empty to keep the Share button switched off. */
(function (g) {
  const APP = g.APP = g.APP || {};
  APP.SHARE = { formId: '1FAIpQLSfOrSHCouMJW_hDyGz6MKWxXvjV1xXmJkjOl748aKOWOA-dzQ', codeEntry: 'entry.77287683' };
})(typeof window !== 'undefined' ? window : globalThis);
