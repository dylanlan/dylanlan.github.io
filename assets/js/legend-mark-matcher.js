/*
 * Legend mark matching, shared by the v2 checklist.
 *
 * The Aisling API returns each legend as free text ("Slew Terror of the Crypt (1) - Deoch 52, Summer",
 * "Wizard by oath of Bob"). all-mark-data.csv stores a canonical text per mark, with <Placeholders>
 * where names go. Both sides are reduced to the same "base text" so they can be compared.
 *
 * Works in the browser (window.LegendMatcher) and Node (module.exports) so it can be tested headless.
 */
(function(root) {
  const PET_NAMES = [
    'male pig',
    'scorpion',
    'wasp',
    'succubus',
    'viper',
    'centipede',
    'erbie',
    'gremlin',
    'marauder',
    'bast',
    'pink floppy',
    'dragon',
    'kardi',
    'horse',
    'deer',
    'blaze',
    'kraken',
    'brawlfish',
    'turtle',
    'holiday erbie',
    'sand rat',
    'leech',
    'smily blob',
    'skrull',
    'grime',
    'beetle',
    'chicken',
    'green starfish',
    'female pig',
    'enchanted beast',
    'three-eyed eagle',
    'golden floppy',
    'giant floppy',
    'kit',
    'blue octopus',
    'spinning doll',
    'ghost',
    'polyp',
    'brown octopus',
    'carnun champion',
    'kelberoth',
    'mouse',
    'red starfish',
    'rouge mushroom 2',
    'rouge mushroom 3',
    'unmasked warrior',
    'chicks',
    'green droplet',
    'fenix',
    'crab',
    'wolf',
    'flame',
    'mantis',
    'pupa',
    'bat',
    'larva',
    'fox',
    'scrummel',
    'smoldy',
    'namu',
    'gel',
    'green wasp',
    'cursed dog',
    'black scorpion',
    'winter erbie',
    'baby brute',
    'grim succubus',
    'grey yowie',
    'snek',
    'reindeer',
    'boney dragon',
    'frog',
    'white baboon',
    'rock scorpion',
    'vulture',
    'salog',
    'hyena',
    'nagetier',
    'nikuru',
  ];

  function getBaseText(fullText) {
    if (!fullText) {
      return '';
    }
    let baseText = fullText;
    // Remove any "- Deoch X" text and anything after it
    baseText = baseText.split(/ (- |since )?Deoch \d+,/)[0].trim();
    baseText = baseText.replace(/^(Mileth|Abel|Piet|Rucesion|Undine|Suomi) mundane birth .+$/, '$1 mundane birth').trim();
    // baseText = baseText.split(/ - (Spring|Summer|Fall|Winter).+/)[0].trim(); // this trims certain marks incorrectly
    baseText = baseText.replace(/\(Deoch \d+[^\)]+\)/, '').trim();
    // Remove any marks ending in a number
    baseText = baseText.replace(/ - \d+$/, '').trim();
    baseText = baseText.replace(/ \(\d+\)$/, '').trim();
    baseText = baseText.replace(/: \d+$/, '').trim();
    baseText = baseText.replace(/ \(\d+\)$/, '').trim();
    baseText = baseText.replace(/ \d+$/, '').trim();
    // Remove pet/friend/buddy names
    // A regex which matches "Owner of pet (pet1|pet2|pet3) .+" from constants.PET_NAMES
    const petRegex = new RegExp(`^Owner of pet (${PET_NAMES.join('|')}) .+$`, 'i');
    baseText = baseText.replace(petRegex, 'Owner of pet $1').trim();
    baseText = baseText.replace(/^Friend of (Leprechaun|Faerie) .+$/, 'Friend of $1').trim();
    baseText = baseText.replace(/^Buddy of (Zombie|Mummy) .+$/, 'Buddy of $1').trim();
    // Remove various Aisling names
    baseText = baseText.replace(/( by oath of) .+/, '$1').trim();
    baseText = baseText.replace(/^Loves \w+$/, 'Loves').trim();
    baseText = baseText.replace(/^Broke up with .+$/, 'Broke up with').trim();
    baseText = baseText.replace(/^Broke up \w+'s love$/, 'Broke up love').trim();
    baseText = baseText.replace(/^Joined \w+ to a lover$/, 'Joined to a lover').trim();
    baseText = baseText.replace(/^Married \w+$/, 'Married').trim();
    baseText = baseText.replace(/^Divorced .+$/, 'Divorced').trim();
    baseText = baseText.replace(/^Performed divorce of \w+$/, 'Performed divorce of').trim();
    baseText = baseText.replace(/^Mentored \w+$/, 'Mentored').trim();
    baseText = baseText.replace(/^Mentored by \w+$/, 'Mentored by').trim();
    baseText = baseText.replace(/^Currently mentored by \w+$/, 'Currently mentored by').trim();
    baseText = baseText.replace(/(, guided by) \w+$/, '$1').trim();
    baseText = baseText.replace(/(Heart of Moon|Heart of Fire) with \w+$/, '$1 with').trim();
    baseText = baseText.replace(/Fair (Queen|King) with \w+$/, 'Fair $1 with').trim();
    baseText = baseText.replace(/(Went on a picnic with) \w+$/, '$1').trim();
    baseText = baseText.replace(/(Plans heresy on) \w+$/, '$1').trim();
    baseText = baseText.replace(/(Instigated heresy against) \w+$/, '$1').trim();
    baseText = baseText.replace(/(Acolye by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^Guided (Monk|Warrior|Rogue|Priest|Wizard) \w+$/, 'Guided $1').trim();
    baseText = baseText.replace(/^- Initiated (Monk|Warrior|Rogue|Priest|Wizard) \w+$/, '- Initiated $1').trim();
    baseText = baseText.replace(/^(\w+ Dugon by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Admitted Citizen) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Initiated Worshipper) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Exiled Guild member) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Exiled from Guild by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Exiled from Mileth by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Exiled from Rucesion by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Exiled from Arena by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Admitted Guild member) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Glioca|Fiosachd|Ceannlaidir|Gramail|Luathas|Sgrios|Cail|Deoch) (Acolyte|Priest|Minister|Cleric|High Priest) by \w+$/, '$1 $2 by').trim();
    baseText = baseText.replace(/^- (Glioca|Fiosachd|Ceannlaidir|Gramail|Luathas|Sgrios|Cail|Deoch) (Worshipper|Probate) by \w+$/, '- $1 $2 by').trim();
    baseText = baseText.replace(/^(Burgess by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Demagogue by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Completed religious geas for) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Completed Guild Geas for) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Completed motley Geas for) \w+$/, '$1').trim();
    baseText = baseText.replace(/^Initiated \w+ into a Motley$/, 'Initiated into a Motley').trim();
    baseText = baseText.replace(/^(Excommunicated) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Excommunicated by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Pardoned exiled of) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Summoned to Court by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Sgath scar by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Sgath summoning on) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Politically Sponsored by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Removed from office by) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Exiled) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Annoyed) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(- Plans coup d'etat of) .+/, '$1').trim();
    baseText = baseText.replace(/^(Formerly known as) \w+$/, '$1').trim();
    baseText = baseText.replace(/^(Arrested by) \w+ \(\(Auto Hunting\)\)$/, '$1').trim();
    baseText = baseText.replace(/^(Mileth College Chancellor),? by .*$/, '$1').trim();
    // Remove more numbers from marks
    baseText = baseText.replace(/^Zombie Slayer Record: .+$/, 'Zombie Slayer Record').trim();
    baseText = baseText.replace(/^Sabonim of \d+ Dugon$/, 'Sabonim of Dugon').trim();
    baseText = baseText.replace(/^Jailed \d+ times - last by \w+$/, 'Jailed').trim();
    baseText = baseText.replace(/^Won \d+ Pit Fights$/, 'Won Pit Fights').trim();
    baseText = baseText.replace(/^Has Defeated \d+ of Oren's Pirates$/, 'Has Defeated Oren\'s Pirates').trim();
    baseText = baseText.replace(/^Murdered \d+ Tagor citizens$/, 'Murdered Tagor citizens').trim();
    baseText = baseText.replace(/^Has \d+ Disciples$/, 'Has Disciples').trim();
    baseText = baseText.replace(/^Sentenced \d+ Criminals$/, 'Sentenced Criminals').trim();
    baseText = baseText.replace(/^Killed \d+ Dark Aislings$/, 'Killed Dark Aislings').trim();
    baseText = baseText.replace(/^Set .+ as (first|second|third) move$/, 'Set as $1 move').trim();
    baseText = baseText.replace(/^(Fire|Water|Earth) Reverence$/, `$1 Reverence`).trim();
    baseText = baseText.replace(/^Founded .+ Guild$/, 'Founded Guild with name').trim();
    baseText = baseText.replace(/^(Founded\s+Guild)$/, `$1`).trim();
    baseText = baseText.replace(/Catcher-$/, 'Catcher').trim();

    let nonIncrementMatch = fullText.match(/^(\w+'s) Redemption at (\w+) - Deoch \d+, \w+$/)
    if (nonIncrementMatch && nonIncrementMatch[1] && nonIncrementMatch[2]) {
        // If the mark is a special non-incrementing Redemption mark
        baseText = `${nonIncrementMatch[1]} Redemption at ${nonIncrementMatch[2]} non-incrementing`;
    }

    nonIncrementMatch = fullText.match(/^Eulogy to (\w+) at (\w+) - Deoch \d+, \w+$/)
    if (nonIncrementMatch && nonIncrementMatch[1] && nonIncrementMatch[2]) {
        // If the mark is a special non-incrementing Eulogy mark
        baseText = `Eulogy to ${nonIncrementMatch[1]} at ${nonIncrementMatch[2]} non-incrementing`;
    }

    nonIncrementMatch = fullText.match(/^(Adoration of Danaan) - Deoch \d+, \w+$/)
    if (nonIncrementMatch && nonIncrementMatch[1]) {
        // If the mark is a special non-incrementing Eulogy mark
        baseText = `Adoration of Danaan non-incrementing`;
    }
  
    // misc fixes
    baseText = baseText.replace(/,$/, '').trim(); // Remove trailing comma

    if (baseText === 'Event') {
        baseText = fullText; // If the base text is just "Event", keep the full text, with Deoch, to keep them distinct
    }

    return baseText;
  }

  /* Fixes applied to both sides after getBaseText, for marks getBaseText doesn't cover. */
  function finalizeKey(key) {
    return key
      .replace(/\s*\(non-incrementing\)$/, ' non-incrementing')
      .replace(/^Event\s*-\s*/, 'Event - ')
      .replace(/^(Barred from Politics by) .+$/, '$1')
      .replace(/^(Arrested by) .+$/, '$1')
      .replace(/^Jailed X times - last by .+$/, 'Jailed')
      .replace(/ \((white|blue|brown|orange|yellow|green)\)$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* Base text of a CSV mark. <Placeholders> are filled with a dummy word first so the same
     rules that strip real names from API legends also apply, then any that remain are dropped:
     "Wizard by oath of <Aisling>" -> "Wizard by oath of" */
  function markKey(markText) {
    const filled = markText.replace(/<[^>]+>/g, 'Xx');
    return finalizeKey(getBaseText(filled)).replace(/\bXx\b/g, '').replace(/\s+/g, ' ').trim();
  }

  function legendKey(legendText) {
    return finalizeKey(getBaseText(legendText));
  }

  /* Builds a lookup from base text -> marks, from parsed CSV rows. */
  function buildIndex(marks) {
    const index = new Map();
    marks.forEach(mark => {
      const key = markKey(mark.text);
      if (!key) return;
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(mark);
    });
    return index;
  }

  /* Matches API legends to marks.
     Returns { matched: Map<mark.text, legendText[]>, unmatched: legendText[] }.
     A legend that matches several marks (ambiguous base text) credits all of them. */
  function matchLegends(legends, index) {
    const matched = new Map();
    const unmatched = [];
    (legends || []).forEach(legend => {
      const text = legend.legend_text;
      const marks = index.get(legendKey(text));
      if (!marks) {
        unmatched.push(text);
        return;
      }
      marks.forEach(mark => {
        if (!matched.has(mark.text)) matched.set(mark.text, []);
        matched.get(mark.text).push(text);
      });
    });
    return { matched, unmatched };
  }

  root.LegendMatcher = { getBaseText, markKey, legendKey, buildIndex, matchLegends };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.LegendMatcher;
})(typeof window !== 'undefined' ? window : globalThis);
