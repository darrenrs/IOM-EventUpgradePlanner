/* What's new, shown on the Changes tab. Player-facing only: the full development history is in docs/DEVLOG.md. */
(function (g) {
  const APP = g.APP = g.APP || {};
  APP.CHANGELOG = [
    {
      title: 'Event Planner 2.0.0',
      date: '2026-12-09',
      items: [
        'First-time setup: answer a few questions and copy your ranks from the game section by section, with Max all and Clear for each section. Run it again any time from Settings.',
        'Event Goal: plan for Wave 100, corrupted Wave 500, or the highest wave you can reach before the event ends, with a forecast graph and a reminder to corrupt at W100.',
        'Upgrade Priority on the Plan, Refinery, Training and Snowflakes tabs: your next 10 upgrades in order, with anything they need listed first, and a Buy button that records each rank.',
        'All your resources in one place at the top of the Plan tab, with an Update button.',
        'Stats tab: your stats like the in-game panel, enemy stats at any wave, how far your runs reach, event coins per hour, smelting and snowfall.',
        'Refinery: locked upgrades shown clearly, a crafting helper for ore and gems on hand, and when to switch off auto gem refining.',
        'Training tree with a node editor, automatic path filling and warnings when a node falls below its unlock requirement.',
        'Snowflakes: passive upgrades first, pets planned where they pay off, and Auto Catch valued for carrying over into the corrupted run.',
        'Boon priority weights based on your current boons and how many of each boon are left in the pool.',
        'Gems: don\'t spend, minimum for your goal, every gem upgrade, or a custom limit.',
        'Themes (Event, Light, Dark) and accessibility options: text size, readable fonts, high contrast, colour-blind palettes, reduced motion and extra spacing.',
        'Save codes to move your planner between devices',
        'Builds can be shared with the developer to help improve the simulation models.',
      ]
    }
  ];
})(typeof window !== 'undefined' ? window : globalThis);
