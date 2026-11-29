'use strict';

const DAY_CLOUDS = [[192,82,.9],[425,115,.65],[734,87,1]];
const CHARCOAL_BOT_OUTLINE = {color:'#edededcc', width:1.25};
const STADIUM_THEMES = {
  day:{
    id:'day', name:'Day',
    sky:[[0,'#adcce0'],[1,'#adcce0']],
    clouds:{color:'#e3edf2', opacity:1, positions:DAY_CLOUDS, baked:true},
    floodlights:null,
    pitch:{base:'#648865', stripe:'#6c906c', tint:'', lines:'#eef2e9'},
    stadium:{tint:'', brightness:1}, crowd:{tint:'', brightness:1},
    botOutline:CHARCOAL_BOT_OUTLINE,
    shadow:{color:'#24372b', opacity:96/255, x:0, y:2, stretch:1, spread:1},
    layers:[{type:'driftingClouds', replaceBakedClouds:true}]
  },
  sunset:{
    id:'sunset', name:'Sunset',
    sky:[[0,'#686182'],[.48,'#bb7d94'],[1,'#f4b684']],
    sun:{x:792, y:139, radius:42, color:'#ffce93'},
    clouds:{color:'#f6b38d', opacity:.78, positions:[[190,62,.95],[410,103,.76],[688,76,.85]]},
    floodlights:null,
    pitch:{base:'#658361', stripe:'#6c8a65', tint:'#d49c6226', lines:'#f5efdf'},
    stadium:{tint:'#b46f6938', brightness:.92},
    crowd:{tint:'#df9b6933', brightness:.88, lights:{color:'#e2ae84', count:8, size:1.1}},
    botOutline:CHARCOAL_BOT_OUTLINE,
    shadow:{color:'#443041', opacity:.26, x:-13, y:4, stretch:1.54, spread:1.25},
    layers:[{type:'driftingClouds', matchDrift:.32}]
  },
  night:{
    id:'night', name:'Night',
    sky:[[0,'#1a263c'],[.62,'#293951'],[1,'#44546a']],
    moon:{x:744, y:63, radius:20, color:'#e0ddc7', shade:'#c6c8ba'},
    clouds:{color:'#647188', opacity:.24, positions:[[223,98,.82],[449,103,.54],[839,118,.62]], baked:true},
    stars:[
      [126,37,1.1],[166,66,.8],[218,29,.9],[281,55,1.05],[343,23,.75],[383,72,.9],
      [463,43,1.15],[542,32,.8],[566,72,.8],[628,47,1.2],[681,84,.82],[698,28,.75],
      [795,37,1],[836,63,.85],[885,32,1.05],[951,81,.75]
    ],
    floodlights:{
      lamps:'#eee2c7', beamColor:'#f4e3c0', poolColor:'#efe0b5',
      // The right tower mirrors this cone.
      cone:[[60,103],[108,103],[478,373],[138,427]],
      beam:[[0,.27],[.46,.11],[1,0]],
      pool:{x:500,y:388,rx:554,ry:119,stops:[[0,.27],[.48,.18],[.8,.07],[1,0]]}
    },
    pitch:{base:'#455f5a', stripe:'#4c6761', tint:'#30445528', lines:'#f7f7ed'},
    stadium:{tint:'#26374772', brightness:.82},
    crowd:{tint:'#26394c67', brightness:.76, lights:{color:'#d9d4b6', count:23, size:1.25}},
    shadow:{color:'#122b30', opacity:.35, x:0, y:3, stretch:1.13, spread:1.2},
    outline:{color:'#e3e9df', width:.95},
    botOutline:CHARCOAL_BOT_OUTLINE,
    layers:[{type:'twinklingStars',color:'#d8dfeb'}]
  }
};

const STADIUM_SEASONS = {
  summer:{id:'summer', name:'Summer', weight:50, weather:{clear:67, overcast:16, rain:17}},
  autumn:{
    id:'autumn', name:'Autumn', weight:25, weather:{clear:36, overcast:32, rain:32},
    sky:{tint:'#bca99730'}, pitch:{tint:'#c2ad5939'},
    stadium:{tint:'#a4836830'}, crowd:{tint:'#a16d4a42'},
    shirts:['#a3674e','#996c54','#baa163','#807954','#b1784d','#825d57','#bdaf89','#74796d'],
    clouds:{tint:'#e7ceb136'},
    layers:[{type:'leaves', limit:'leaves', color:'#bc824a', opacity:.65, speed:15, drift:22}]
  },
  winter:{
    id:'winter', name:'Winter', weight:25, weather:{clear:31, overcast:16, rain:13, snow:40},
    sky:{tint:'#c4d8e449'}, pitch:{tint:'#a0beb341'},
    stadium:{tint:'#9eaeba37'}, crowd:{tint:'#8eabc432'},
    shirts:['#6b819d','#617b91','#9bb3bc','#688d8f','#8797ad','#807b9c','#c4d0d1','#687f8b'],
    clouds:{tint:'#dcebf643'}, scenery:{frost:'#d5ece161', snowCap:'#d5e1e9b2', hats:'#8c9eb2'}
  }
};

const STADIUM_WEATHER = {
  clear:{id:'clear', name:'Clear'},
  overcast:{
    id:'overcast', name:'Overcast',
    sky:{tint:'#8a979e85', brightness:.95}, pitch:{tint:'#7b8d9b2e', brightness:.92},
    stadium:{tint:'#78879627', brightness:.91}, crowd:{tint:'#889aab25', brightness:.93},
    clouds:{tint:'#a5b2bca6', size:1.16, opacity:.94}, stars:.52, ambience:'wind'
  },
  rain:{
    id:'rain', name:'Rain',
    sky:{tint:'#546b8144', brightness:.76}, pitch:{tint:'#30495343', brightness:.86},
    stadium:{tint:'#455c7237', brightness:.82}, crowd:{tint:'#45607b31', brightness:.83},
    clouds:{tint:'#748ca68c', size:1.13, opacity:.9}, stars:.38, beam:1.38, ambience:'rain',
    scenery:{sheen:'#bad3e025'},
    layers:[
      {type:'rain', limit:'rainFar', color:'#c2dbef', opacity:.24, speed:280},
      {type:'rain', limit:'rainNear', color:'#d5e9f6', opacity:.42, speed:410},
      {type:'ripples', limit:'ripples', color:'#d6ebf6', opacity:.28}
    ]
  },
  snow:{
    id:'snow', name:'Snow',
    sky:{tint:'#c0d3e044'}, pitch:{tint:'#baccc834'},
    stadium:{tint:'#aabfc930'}, crowd:{tint:'#a3baca26'},
    clouds:{tint:'#e6f1f67a', size:1.05, opacity:.9}, stars:.65, ambience:'wind',
    layers:[
      {type:'snow', limit:'snowFar', color:'#e3edf5', opacity:.42, speed:20, drift:15},
      {type:'snow', limit:'snowNear', color:'#f1f6fb', opacity:.65, speed:33, drift:25}
    ]
  }
};

const STADIUM_CHOICES = {timeOfDay:STADIUM_THEMES, season:STADIUM_SEASONS, weather:STADIUM_WEATHER};
const STADIUM_HISTORY_KEY = 'ragdoll-kick.last-stadium';

function readStadiumChoice(key,id) {
  return typeof id === 'string' && Object.hasOwn(STADIUM_CHOICES[key],id) ? id : 'random';
}

function readLastStadium() {
  try {
    const saved=JSON.parse(localStorage.getItem(STADIUM_HISTORY_KEY));
    if (saved && Object.keys(STADIUM_CHOICES).every(key=>readStadiumChoice(key,saved[key]) !== 'random')) return saved;
  } catch {}
  return null;
}

function rememberStadium(conditions) {
  try { localStorage.setItem(STADIUM_HISTORY_KEY,JSON.stringify(conditions)); } catch {}
}

function stadiumThemeRoller(seed) {
  const ids = Object.keys(STADIUM_THEMES);
  // Keep theme rolls independent of match and effect randomness.
  let state = seed >>> 0;
  const roll = new Uint32Array(1);
  return previous => {
    const choices = ids.length > 1 ? ids.filter(id => id !== previous) : ids;
    if (Number.isFinite(seed)) {
      state = (Math.imul(state,1664525)+1013904223) >>> 0;
      return choices[Math.floor(state/0x100000000*choices.length)];
    }
    const limit = 2**32-2**32%choices.length;
    do { crypto.getRandomValues(roll); } while (roll[0]>=limit);
    return choices[roll[0]%choices.length];
  };
}

function stadiumConditionsRoller(seed) {
  const rollTime = stadiumThemeRoller(seed);
  // The original time-of-day sequence uses its own stream.
  let state = (seed ^ 0x9e3779b9) >>> 0;
  const sample = new Uint32Array(1);
  return (settings,previous=null,{keepTime=false,loading=false}={}) => {
    const randomTime = settings.timeOfDay === 'random';
    let timeOfDay = keepTime ? previous.timeOfDay :
      randomTime ? rollTime(loading ? undefined : previous?.timeOfDay) : settings.timeOfDay;
    const choices = [];
    let total = 0, largest = 0, previousStart = 0, previousWeight = 0;
    for (const season of Object.values(STADIUM_SEASONS)) {
      if (settings.season !== 'random' && settings.season !== season.id) continue;
      for (const weather of Object.values(STADIUM_WEATHER)) {
        const weatherWeight = settings.weather === 'random' ? season.weather[weather.id] :
          settings.weather === weather.id ? 100 : 0;
        if (!weatherWeight) continue;
        const weight = season.weight*weatherWeight;
        const repeat = previous?.timeOfDay === timeOfDay && previous.season === season.id && previous.weather === weather.id;
        if (repeat) { previousStart = total; previousWeight = weight; }
        choices.push({season:season.id, weather:weather.id, weight, repeat});
        largest = Math.max(largest,weight);
        total += weight;
      }
    }
    const only = choices[0];
    if (choices.length === 1) {
      if (loading && randomTime && previousWeight) timeOfDay=rollTime(timeOfDay);
      return {timeOfDay, season:only.season, weather:only.weather};
    }
    if (Number.isFinite(seed)) {
      state = (Math.imul(state,1664525)+1013904223) >>> 0;
      sample[0] = state;
    } else crypto.getRandomValues(sample);
    const unit = sample[0]/0x100000000;
    // A half-turn through the weighted choices preserves their frequencies without repeating.
    // If one choice exceeds half the total, exclude the last choice and use the remaining weights.
    const rotate = previousWeight && largest <= total/2;
    let pick = rotate ? (previousStart+unit*previousWeight+total/2)%total : unit*(total-previousWeight);
    for (const {season,weather,weight,repeat} of choices) {
      if ((rotate || !repeat) && (pick -= weight) < 0) return {timeOfDay,season,weather};
    }
  };
}

function sameStadiumConditions(a,b) {
  return a?.timeOfDay === b.timeOfDay && a.season === b.season && a.weather === b.weather;
}
