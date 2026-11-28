// Content for info.html?c=<key>. Every number must come from the cited source.
// Sections play in order; d = seconds on screen. Types:
//   hook  {big:[l1,l2], sub, clip?:{fr,from,to}}     (a cold-open clip from hook/ is used when ?hookn=N)
//   pair  {title:[a,b], a:{name,note,fr,from,to}, b:{...}}
//   bars  {title:[a,b], study, keys:[a,b], rows:[{name,unit,a,b}], foot}
//   versus{title:[a,b], study, keys:[a,b], rows:[{name,a,b,win:'a'|'b'|'tie'}], foot}
//   calc  {title:[a,b], big, unit, sub, rows:[[left,right]], foot}
//   take  {big:[a,b], sub, small}
//   cta   {line:[a,b], sub}
window.INFOS = {
  squat_depth: { sections: [
    { type:'hook', d:2.4, big:['Your squat','stops working here'] },
    { type:'pair', d:3.6, title:['Half','vs full'], a:{name:'Half squat',note:'Stops well above parallel',fr:'fr_Classic_Barbell_Squat',from:0,to:55}, b:{name:'Full squat',note:'Thighs past parallel',fr:'fr_Classic_Barbell_Squat',from:0,to:196} },
    { type:'bars', d:5.6, title:['Same lift.','Different results.'], study:'10 weeks · MRI scans · Kubo et al., 2019', keys:['Half squat','Full squat'],
      rows:[{name:'Glutes',unit:'% bigger',a:2.2,b:6.7},{name:'Inner thighs',unit:'% bigger',a:2.7,b:6.2},{name:'Full squat strength',unit:'% stronger',a:11.3,b:31.8}], foot:'Quads grew about the same in both groups' },
    { type:'take', d:1.8, big:['Go deep.','Own the bottom.'], sub:'Squat as low as you can control with good form. Thighs at least to parallel.', small:'Small study: 17 men, 10 weeks.' },
    { type:'cta', d:1.6, line:['Save this','for leg day'], sub:'Send it to your gym partner' },
  ]},
  rest_time: { sections: [
    { type:'hook', d:2.4, big:['You are resting','too little'], sub:'1 minute vs 3 minutes between sets', clip:{fr:'fr_Classic_Barbell_Squat',from:0,to:196} },
    { type:'pair', d:3.4, title:['Same workout.','Different rest.'], a:{name:'1 minute',note:'Rest between sets',fr:'fr_Classic_Barbell_Squat',from:0,to:196}, b:{name:'3 minutes',note:'Rest between sets',fr:'fr_Classic_Barbell_Squat',from:0,to:196} },
    { type:'versus', d:5.8, title:['After','8 weeks'], study:'21 trained men · Schoenfeld et al., 2016', keys:['1 min rest','3 min rest'],
      rows:[{name:'Squat strength',a:'Less',b:'More',win:'b'},{name:'Bench strength',a:'Less',b:'More',win:'b'},{name:'Thigh muscle growth',a:'Less',b:'More',win:'b'},{name:'Muscle endurance',a:'Same',b:'Same',win:'tie'}], foot:'Same exercises, sets and reps. Only the rest changed.' },
    { type:'take', d:1.8, big:['Rest longer','on big lifts.'], sub:'Squats, bench, rows: give yourself around 3 minutes so every set counts.', small:'Small study: 21 men, 8 weeks.' },
    { type:'cta', d:1.6, line:['Save this','for your next session'], sub:'Send it to the friend who rushes every set' },
  ]},
  protein: { sections: [
    { type:'hook', d:2.4, big:['How much protein','do you need?'], sub:'The answer from 49 studies' },
    { type:'calc', d:6.2, title:['The','number'], big:'1.6', unit:'g per kg of body weight a day', sub:'Above this, extra protein added no more muscle on average.',
      rows:[['60 kg','96 g'],['70 kg','112 g'],['80 kg','128 g'],['90 kg','144 g'],['100 kg','160 g']], foot:'Your body weight × 1.6 = grams of protein a day' },
    { type:'versus', d:3.0, title:['What','matters'], study:'Meta-analysis · 1,863 people · Morton et al., 2018', keys:['Less effect','More effect'],
      rows:[{name:'Lifting weights too',a:'',b:'Needed',win:'b'},{name:'Training experience',a:'',b:'Helps more',win:'b'},{name:'Getting older',a:'Helps less',b:'',win:'a'}], foot:'Protein supports training. It does not replace it.' },
    { type:'take', d:1.8, big:['Hit your','number daily.'], sub:'Weight in kg × 1.6. Track it in your food log so you actually hit it.', small:'An average across studies, not an exact limit.' },
    { type:'cta', d:1.6, line:['Save this','for your next shop'], sub:'Send it to someone who lives on protein shakes' },
  ]},
  load: { sections: [
    { type:'hook', d:2.4, big:['Light or heavy','weights?'], sub:'Which builds more muscle', clip:{fr:'fr_bbcurl',from:0,to:196} },
    { type:'pair', d:3.4, title:['Same','exercise'], a:{name:'Light',note:'Higher reps',fr:'fr_bbcurl',from:0,to:196}, b:{name:'Heavy',note:'Lower reps',fr:'fr_bbcurl',from:0,to:196} },
    { type:'versus', d:5.8, title:['What the','research found'], study:'Meta-analysis · Schoenfeld et al., 2017', keys:['Light','Heavy'],
      rows:[{name:'Muscle growth',a:'Similar',b:'Similar',win:'tie'},{name:'Max strength',a:'Less',b:'More',win:'b'}], foot:'When the sets were taken close to failure.' },
    { type:'take', d:1.8, big:['Pick your','goal.'], sub:'Building muscle: both work if you push close to failure. Getting stronger: lift heavy.', small:'Light sets only work when they are hard.' },
    { type:'cta', d:1.6, line:['Save this','for your next session'], sub:'Send it to your gym partner' },
  ]},
};
