/* Build sharing (Share tab): sends the build code, and any extra details the player fills in, to a Google Form in
   the background.
   formId:    the long id in the form's link, https://docs.google.com/forms/d/e/FORM_ID/viewform
   codeEntry: the entry id of the paragraph question for the code, e.g. entry.123456789
              (Form menu → Get pre-filled link → type anything → Get link → copy the entry.NNN part).
   fields:    entry ids of the optional extra-detail questions. A field appears on the Share tab only once its
              entry id is filled in here; leave one as '' to hide it. Question titles and types are in
              docs/SHARING.md.
   Leave formId empty to keep the Share button switched off. */
(function (g) {
  const APP = g.APP = g.APP || {};
  APP.SHARE = {
    formId: '1FAIpQLSfOrSHCouMJW_hDyGz6MKWxXvjV1xXmJkjOl748aKOWOA-dzQ',
    codeEntry: 'entry.77287683',
    fields: {
      maxHp: 'entry.601312443',       // Max HP
      atk: 'entry.1202436251',        // Attack Damage
      crit: 'entry.85708162',         // Crit Chance %
      coinInc: 'entry.1511613144',    // Coin Income %
      lastWave: 'entry.987532379',    // Last run ended at wave
      lastMode: 'entry.172145689',    // Last run was (Live / Offline)
      offH: 'entry.431100788',        // Offline time away (hours); typed as shown in game and sent as hours
      offKills: 'entry.131722324',    // Offline enemies defeated
      offBosses: 'entry.721418098',   // Offline bosses defeated
      offRetreats: 'entry.293012803', // Offline times retreated
      offCoins: 'entry.737224594',    // Offline coins shown
      offSnow: 'entry.2140459162',    // Offline snowflakes shown
      offOres: 'entry.482544138',     // Offline ores shown (total)
      offBars: 'entry.1435408304',    // Offline bars shown (total)
      notes: 'entry.34700618'         // Anything that looked wrong?
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
