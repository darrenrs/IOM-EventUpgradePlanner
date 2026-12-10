/* What's new, shown on the Changes tab, newest first. Player-facing only: the full development history is in
   docs/DEVLOG.md, and the versioning rules and the draft for the next release are in docs/RELEASING.md.
   2.0.0 is the one entry that lists everything new since 1.0. Later entries describe that release only, at a high
   level, grouped as new / improved / fixed. APP.VERSION is the top entry's version. */
(function (g) {
  const APP = g.APP = g.APP || {};
  APP.CHANGELOG = [
    {
      version: '2.2.3',
      date: '2026-12-10',
      items: {
        improved: [
          'Training tree: smarter unlock paths. When the next row can be opened from two different nodes, the planner picks the one that gives you more useful stats.'
        ]
      }
    },
    {
      version: '2.2.2',
      date: '2026-12-09',
      items: {
        improved: [
          'Credits: the Idle Obelisk Miner Wiki and its contributors are credited as a source, under the wiki\'s CC BY-NC-SA 4.0 licence.'
        ],
        fixed: [
          'Pressing Buy or Bought for a rank you already have (for example on a list that hadn\'t refreshed yet) no longer takes the cost a second time.'
        ]
      }
    },
    {
      version: '2.2.1',
      date: '2026-12-09',
      items: {
        improved: [
          'First-time setup: Max all asks for a second tap before setting a whole section to max.',
          'Ore income estimates use updated spawn odds for each ore type.',
          'Share tab: more of the "While you were away" summary can be entered (enemies, bosses, retreats, snowflakes, ores and bars), the time away is typed the way the game shows it (46m 34s), and amounts like 578k are understood.'
        ]
      }
    },
    {
      version: '2.2.0',
      date: '2026-12-09',
      items: {
        new: [
          'Help tab with a short Guide to the planner. Tap a ? next to anything confusing to jump to its explanation, then Back to return. What\'s new and Credits are in Help too.',
          'Playstyle settings: Tap ore nodes while live, and Snowflake plan (Best overall progress, or Passives first).',
          'Share tab: optional extra details from the game, plus your best wave and resource history, to help tune the estimates. Nothing is sent unless you press Share.'
        ],
        improved: [
          'Forecasts are closer to real player progress.',
          'Event start and end times are shown in your time zone.',
          'Wide screens: tabs fit on one row, and Boons uses the same two-column layout as Training and Snowflakes.',
          'Importing a build code is more forgiving of copy and paste changes.'
        ],
        fixed: [
          'Boon picks in the corrupted run now match the game, so Max HP and Attack line up with your in-game stats.',
          'Phones: tapping a number box selects its value, the next button moves to the next box, and the training tree no longer jumps to the top.',
          'Keyboard: clearer focus highlight, and Tab no longer jumps back to the top of the page.'
        ]
      }
    },
    {
      version: '2.1.0',
      date: '2026-12-09',
      items: {
        new: ['First-time setup: answer a few questions and copy your ranks from the game section by section, with Max all and Clear for each section. Run it again any time from Settings.']
      }
    },
    {
      version: '2.0.0',
      date: '2026-12-09',
      intro: 'Everything new since version 1.0.',
      items: [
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
  APP.VERSION = APP.CHANGELOG[0].version;
})(typeof window !== 'undefined' ? window : globalThis);
