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
  sleep: { sections: [
    { type:'hook', d:2.4, big:['Bad sleep','steals your gains'], sub:'Same diet. Different sleep.' },
    { type:'bars', d:7.2, title:['14 days','on a diet'], study:'10 adults · same calories · Nedeltcheva et al., 2010', keys:['5.5 h sleep','8.5 h sleep'],
      rows:[{name:'Fat lost',unit:'kg',a:0.6,b:1.4,pre:'',suf:' kg'},{name:'Lean mass lost',unit:'kg',a:2.4,b:1.5,pre:'',suf:' kg'},{name:'Total weight lost',unit:'kg',a:3.0,b:2.9,pre:'',suf:' kg'}], foot:'Same weight lost. Short sleep made more of it muscle, not fat.' },
    { type:'take', d:3.8, big:['Sleep is','training.'], sub:'Cutting? Protect your sleep or you lose muscle instead of fat.', small:'Small study: 10 people, 2 weeks each way.' },
    { type:'cta', d:1.6, line:['Save this','before your cut'], sub:'Send it to someone who sleeps 5 hours' },
  ]},
  stretch: { sections: [
    { type:'hook', d:2.4, big:['Stop stretching','before you lift'], sub:'What 104 studies found', clip:{fr:'fr_Classic_Barbell_Squat',from:0,to:196} },
    { type:'versus', d:6.4, title:['Static stretch','right before'], study:'Meta-analysis · 104 studies · Simic et al., 2013', keys:['No stretch','Stretch first'],
      rows:[{name:'Max strength',a:'Baseline',b:'-5.4%',win:'a'},{name:'Explosive power',a:'Baseline',b:'-2.0%',win:'a'},{name:'Short holds 45s or less',a:'',b:'Smallest drop',win:'tie'}], foot:'The longer you hold a stretch, the bigger the drop.' },
    { type:'take', d:4.6, big:['Warm up','instead.'], sub:'Do light sets of the lift itself. If you stretch, keep each hold under 45 seconds.', small:'Effects are short-term, right after stretching.' },
    { type:'cta', d:1.6, line:['Save this','for your warm-up'], sub:'Send it to your gym partner' },
  ]},
  frequency: { sections: [
    { type:'hook', d:2.4, big:['Train each muscle','once a week?'], sub:'Research says twice', clip:{fr:'fr_flatbench',from:0,to:196} },
    { type:'pair', d:3.2, title:['Once','vs twice'], a:{name:'1x a week',note:'Bro split',fr:'fr_flatbench',from:0,to:196}, b:{name:'2x a week',note:'Each muscle',fr:'fr_flatbench',from:0,to:196} },
    { type:'versus', d:5.8, title:['What the','research found'], study:'Meta-analysis · 10 studies · Schoenfeld et al., 2016', keys:['1x a week','2x a week'],
      rows:[{name:'Muscle growth',a:'Less',b:'More',win:'b'},{name:'Same total sets',a:'Similar',b:'Similar',win:'tie'}], foot:'Twice a week makes it easier to fit in enough sets.' },
    { type:'take', d:2.0, big:['Hit it','twice.'], sub:'Split your weekly sets for each muscle over 2 sessions.', small:'Total weekly sets matter most.' },
    { type:'cta', d:1.6, line:['Save this','for your next split'], sub:'Send it to the bro split guy' },
  ]},
  free_machines: { sections: [
    { type:'hook', d:2.4, big:['Machines don\'t','build real muscle?'], sub:'13 studies settled it' },
    { type:'pair', d:3.4, title:['Free weights','vs machines'], a:{name:'Free weights',note:'Dumbbells and barbells',fr:'fr_dbbench',from:0,to:196}, b:{name:'Machines',note:'Fixed path, guided',fr:'fr_pulldown',from:0,to:196} },
    { type:'versus', d:5.8, title:['After 6+','weeks'], study:'13 studies · 1,016 adults · Haugen et al., 2023', keys:['Free weights','Machines'],
      rows:[{name:'Muscle growth',a:'Same',b:'Same',win:'tie'},{name:'Overall strength',a:'Same',b:'Same',win:'tie'},{name:'Strength on free-weight tests',a:'More',b:'Less',win:'a'}], foot:'You get strongest at the lift you actually train.' },
    { type:'take', d:1.8, big:['Use both.','Train hard.'], sub:'Muscle grows from effort, not from the equipment. Pick what you enjoy and can push hard on.', small:'Meta-analysis of 13 training studies.' },
    { type:'cta', d:1.6, line:['Save this','and stop arguing'], sub:'Send it to the gym bro who hates machines' },
  ]},
};
