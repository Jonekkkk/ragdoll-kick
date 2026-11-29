'use strict';

const SHOP_CATEGORIES = {explosion:'Explosions', stickman:'Stickman', hats:'Hats', balls:'Balls'};
const DEFAULT_LOADOUT = Object.freeze({explosion:CFG.goal.defaultId, stickman:'white', hats:'none', balls:'classic'});
const SHOP_RARITIES = {common:'Common', rare:'Rare', epic:'Epic', legendary:'Legendary'};
const SHOP_REVIEW_POSES = ['Standing','Running','Ragdoll'];

const SHOP_ITEMS = new Map([
  {id:'confetti', category:'explosion', name:'Confetti', rarity:'common', effect:'None',
    art:{ink:'#f7e4ad', fill:'#90cdd1', mark:'M-13 -9l4 1 -1 4 -4 -1Z M-4 -16l4 2 -2 4 -4 -2Z M9 -12l4 -2 2 4 -4 2Z M5 -2l4 2 -2 4 -4 -2Z M-10 5l4 -2 2 4 -4 2Z M12 7l4 1 -1 4 -4 -1Z', detail:'M-4 12l4 -5 3 7Z M0 -6l4 -2 -1 5Z M-16 1l5 -2 -1 5Z'}},
  {id:'shockwave', category:'explosion', name:'Shockwave', rarity:'common', effect:'Launch',
    art:{ink:'#e2eace', fill:'#a9c989', mark:'M-17 6C-16 -10 16 -10 17 6L14 6C12 -6 -12 -6 -14 6Z M-11 6C-11 -3 11 -3 11 6L8 6C8 1 -8 1 -8 6Z', detail:'M-4 6L0 -1l4 7Z M-20 9h40v2h-40Z'}},
  {id:'lightning', category:'explosion', name:'Lightning', rarity:'rare', effect:'Zap',
    art:{ink:'#def8ff', fill:'#7aa5e9', mark:'M1 -17h12L4 -3h9L-6 17l5 -14h-8Z', detail:'M-12 -9l-4 4h4l-3 7 8 -8h-4Z M15 6l4 -2 -2 5Z'}},
  {id:'levitate', category:'explosion', name:'Levitate', rarity:'rare', effect:'Float',
    art:{ink:'#f3d5ed', fill:'#b69ee0', mark:'M0 -16l7 9h-4v11h-6v-11h-4Z M0 8a14 4 0 1 0 0 8a14 4 0 1 0 0 -8Z M0 10a10 2 0 1 1 0 4a10 2 0 1 1 0 -4Z', detail:'M-13 -11l3 5 -3 5 -3 -5Z M13 -5l3 5 -3 5 -3 -5Z'}},
  {id:'ice', category:'explosion', name:'Ice', rarity:'epic', effect:'Freeze',
    art:{ink:'#ccefff', fill:'#77b6db', mark:'M-14 12L-9 -6l5 11L0 -16l9 7 -4 14 10 -6 -2 13Z', detail:'M0 -16l4 10 -5 16 -3 -5Z M9 -9l-2 11 6 -4 -4 9h-4Z'}},
  {id:'meteor', category:'explosion', name:'Meteor', rarity:'epic', effect:'Launch',
    art:{ink:'#e88863', fill:'#ffe0a0', mark:'M-13 12c-7 -7 -1 -14 5 -16l17 -9 -4 7 12 -6 -9 14c-5 10 -13 17 -21 10Z', detail:'M-12 10a7 7 0 1 1 10 -10a7 7 0 1 1 -10 10Z M10 -14l7 -4 -3 5Z'}},
  {id:'blackHole', category:'explosion', name:'Black Hole', rarity:'legendary', effect:'Pull',
    art:{ink:'#c9afe9', fill:'#8173b6', mark:'M18 -2C6 -20 -17 -10 -11 3C-8 10 4 11 8 3C7 15 -10 16 -16 7C-25 -8 0 -25 18 -2Z', detail:'M-18 4C-3 20 19 9 12 -3C9 -9 -2 -10 -6 -4C-7 -15 10 -15 16 -8C27 6 3 24 -18 4Z'}},
  {id:'nuke', category:'explosion', name:'Nuke', rarity:'legendary', effect:'Launch',
    art:{ink:'#eea174', fill:'#ffe0a0', mark:'M-4 7v-7h-8c-7 0 -8 -7 -3 -9c1 -8 15 -10 20 -4c8 -2 13 4 10 8c5 2 3 6 -2 6h-9v6l7 4v3h-22v-3Z', detail:'M-11 -8c3 -7 13 -7 15 -3c-6 -1 -9 1 -11 4Z M-18 13h5v2h-5Z M13 13h5v2h-5Z'}},

  {id:'white', category:'stickman', name:'White', rarity:'common'},
  {id:'sky', category:'stickman', name:'Sky Blue', rarity:'common', art:{body:'#8fd2f6', edge:'#294459', accent:'#5689c5'}},
  {id:'mint', category:'stickman', name:'Mint', rarity:'common', art:{body:'#c6f4dc', edge:'#2b514b', accent:'#55bda6'}},
  {id:'orange', category:'stickman', name:'Orange', rarity:'rare', art:{body:'#ffb175', edge:'#603d34', accent:'#c86345'}},
  {id:'pink', category:'stickman', name:'Pink', rarity:'rare', art:{body:'#f4a8cf', edge:'#623c56', accent:'#b55f90'}},
  {id:'gold', category:'stickman', name:'Gold', rarity:'legendary', art:{body:'#f6cc68', edge:'#584432', accent:'#b17c36', shine:'#fff2b3'}},

  {id:'none', category:'hats', name:'None', rarity:'common'},
  {id:'cap', category:'hats', name:'Cap', rarity:'common', art:{ink:'#2d3c49', fill:'#719dc0', light:'#c4e5ee',
    shape:'M-7 -6.1C-7.4 -13.6 4.4 -15.8 7.4 -7.2L12.8 -6.8Q14 -6.6 12.8 -5.1L7.7 -4.9Q.3 -7 -7 -5.3Z', detail:'M-4.9 -9C-3.7 -11.7 -.2 -12.2 2 -11.4L.5 -10.7Q-2 -11 -4 -8.5Z'}},
  {id:'beanie', category:'hats', name:'Beanie', rarity:'common', art:{ink:'#513746', fill:'#d4869b', light:'#f7c5ce',
    shape:'M-7.3 -6.3C-7.1 -15.9 5.3 -17.3 7.2 -6.3Z', pom:'M-2.7 -14.7a2.4 2.4 0 1 1 4.8 0a2.4 2.4 0 1 1 -4.8 0Z',
    trim:'M-7.1 -8.1Q0 -10 7.1 -8.1l.6 2.1Q0 -7.4 -7.7 -6Z', detail:'M-4.7 -10.1Q-4.4 -12.9 -1.3 -13.4l.3 .9q-2.2 .9 -2.6 2.2Z'}},
  {id:'headband', category:'hats', name:'Headband', rarity:'common', art:{ink:'#574044', fill:'#e88f76', light:'#ffcf9e', tails:true,
    shape:'M-7.8 -5.1Q-1.4 -8.2 7.6 -5.7l.8 2.7Q-.4 -5.5 -8.3 -2.6Z M-8.2 -5.2q-2.4 .6 -1.7 2.4q.5 1.3 2.6 .4Z', detail:'M-5.8 -5.2Q-1.1 -6.9 2.9 -5.8L2.7 -5Q-1.9 -5.9 -5.9 -4.4Z'}},
  {id:'party', category:'hats', name:'Party Hat', rarity:'rare', art:{ink:'#4d4059', fill:'#bb91d4', light:'#fce5a7', marker:9,
    shape:'M-5.9 -7.1L-2.4 -21 6 -6.8Q.6 -9.4 -5.9 -7.1Z',
    trim:'M-4.15 -14.1l4.7 -1.7 1 1.8 -6.4 2.3Z M-5.3 -9.8l8.1 -2.6 1.1 1.9 -9.6 3Z',
    pom:'M-4.4 -21a2.2 2.2 0 1 1 4.4 0a2.2 2.2 0 1 1 -4.4 0Z', detail:'M-3.4 -21.7l1.4 -.5 -.5 1.1Z'}},
  {id:'top', category:'hats', name:'Top Hat', rarity:'rare', art:{ink:'#302d46', fill:'#766c91', light:'#cdc0de', marker:6,
    shape:'M-6.3 -8l-.8 -11.2q6.8 -1.4 13.7 0l-.9 11.2 3.6 .7Q10.5 -5 7.5 -5.1Q0 -6.6 -8.5 -5.2q-2 .1 -1.4 -1.9Z',
    trim:'M-6.3 -11.1Q0 -12 6 -11.2l-.3 2.3Q0 -9.6 -6.3 -8.6Z', detail:'M-5.4 -17.8l1.2 -.2 .2 5.1 -1.1 .2Z'}},
  {id:'crown', category:'hats', name:'Crown', rarity:'epic', art:{ink:'#634836', fill:'#f3c166', light:'#fff0bb', gem:'#ad625f', marker:5,
    shape:'M-7.1 -6.5l-2 -8.4 4.8 2 1.1 -5.3 3.4 4.5 3.4 -4.6 1.1 5.2 4.6 -2 -2 8.6Q0 -8.5 -7.1 -6.5Z',
    trim:'M.1 -12.2l2.1 2.2 -2.1 1.8 -2.1 -1.8Z', detail:'M-6.1 -8.7q1.7 -.5 3.9 -.6l.4 .7 -4.2 .8Z'}},

  {id:'classic', category:'balls', name:'Classic', rarity:'common'},
  {id:'basketball', category:'balls', name:'Basketball', rarity:'common', art:{ink:'#5e3b2f', fill:'#ee9e62', light:'#ffd0a0',
    seams:'M-12.4 0h24.8 M0 -12.4v24.8 M-10.1 -7.1C-1.9 -5.9 -1.9 5.9 -10.1 7.1 M10.1 -7.1C1.9 -5.9 1.9 5.9 10.1 7.1', detail:'M-7.8 -7.8Q-5.3 -10.7 -2.6 -11v1.6q-2 .5 -3.7 2.5Z'}},
  {id:'beach', category:'balls', name:'Beach Ball', rarity:'rare', art:{ink:'#394455', fill:'#f8ead5', light:'#fff6e8', panel:'#d37b7d',
    fields:'M-9.4 -8.1C-3.1 -8.5 5 -4.5 10.2 7A12.4 12.4 0 0 1 2.7 12.1Q4.3 1.8 -9.4 -8.1Z',
    second:'#7cabd2', secondField:'M-9.4 -8.1q12.8 -3.5 21.4 5A12.4 12.4 0 0 0 3.3 -12Q-2.5 -11.7 -9.4 -8.1Z',
    detail:'M-9.9 -7.3q.8 -2.1 3.2 -2.3l1.9 1.3 -2.1 1.9Z'}},
  {id:'golden', category:'balls', name:'Golden Ball', rarity:'epic', art:{ink:'#604a33', fill:'#edbd60', light:'#fff1b1', panel:'#ad7838',
    fields:'M.1 -5.8l5.5 3.8 -2 6.6h-6.8l-2.1 -6.5Z M-9 -7.6l4.4 -2.5 -.7 2.9 -3.2 1.7Z M7.9 -6.8l3.9 2.4 -.2 3.5 -2.8 -2.4Z M5.2 8.5l4.4 -2.6 -.7 3.3 -4.2 2.1Z',
    detail:'M-10.4 -1.8Q-10.1 3.4 -4.7 9.5l-2.3 -.4q-4.7 -3.8 -4.7 -9.6Z'}}
].map(item => [item.id, {...item, price:item.id === DEFAULT_LOADOUT[item.category] ? 0 : CFG.shop.prices[item.rarity]}]));

// Compile once. Match frames reuse the same paths as the card art and previews.
const COSMETIC_PATHS = new Map();
function cosmeticPath(data) {
  let path = COSMETIC_PATHS.get(data);
  if (!path) {
    path = new Path2D(data);
    COSMETIC_PATHS.set(data,path);
  }
  return path;
}
if (typeof Path2D !== 'undefined') {
  for (const {art} of SHOP_ITEMS.values()) {
    for (const value of Object.values(art ?? {})) {
      if (typeof value === 'string' && value.startsWith('M')) cosmeticPath(value);
    }
  }
}

function fillCosmeticPath(c, data, color, rule = 'nonzero') {
  c.fillStyle = color;
  c.fill(cosmeticPath(data),rule);
}

function drawCosmeticHat(c, art, player, still) {
  const sway = !still && player.state === 'active' ? CFG.shop.hatSway*Math.sin(player.stride)*Math.min(1,Math.abs(player.vx)/200) : 0;
  const landing = !still && player.state === 'active' ? clamp(player.squash*CFG.shop.hatLanding,-.09,.09) : 0;
  c.save();
  c.translate(0,-7);
  c.rotate(sway+landing);
  c.translate(0,7);
  c.lineWidth = 1.25;
  c.strokeStyle = art.ink;
  if (art.tails) {
    const flutter = still ? 0 : clamp(player.vx*player.facing/170,-1.2,1.2)*Math.sin(player.stride*1.2);
    c.beginPath();
    c.moveTo(-8,-4);
    c.quadraticCurveTo(-11,-3+flutter,-15,-5+flutter);
    c.lineTo(-13,-2+flutter);
    c.quadraticCurveTo(-10,-1,-8,-3);
    c.quadraticCurveTo(-10,0,-13,1-flutter);
    c.lineTo(-10.6,1.7-flutter);
    c.quadraticCurveTo(-8.8,1,-7.6,-2.9);
    c.closePath();
    c.fillStyle = art.fill;
    c.fill();
    c.stroke();
  }
  fillCosmeticPath(c,art.shape,art.fill);
  c.stroke(cosmeticPath(art.shape));
  if (art.trim) fillCosmeticPath(c,art.trim,art.gem ?? art.light);
  if (art.pom) {
    fillCosmeticPath(c,art.pom,art.light);
    c.stroke(cosmeticPath(art.pom));
  }
  fillCosmeticPath(c,art.detail,art.light);
  c.restore();
}

function drawCosmeticBall(c, art) {
  c.fillStyle = art.ink;
  c.beginPath();
  c.arc(0,0,14,0,Math.PI*2);
  c.fill();
  c.beginPath();
  c.arc(0,0,12.4,0,Math.PI*2);
  c.fillStyle = art.fill;
  c.fill();
  if (art.seams) {
    c.lineWidth = 1.25;
    c.strokeStyle = art.ink;
    c.stroke(cosmeticPath(art.seams));
  }
  if (art.fields) fillCosmeticPath(c,art.fields,art.panel);
  if (art.secondField) fillCosmeticPath(c,art.secondField,art.second);
  fillCosmeticPath(c,art.detail,art.light);
}

class ShopFrame {
  reset() {
    this.left = this.top = Infinity;
    this.right = this.bottom = -Infinity;
  }

  include(left,top,right,bottom) {
    this.left = Math.min(this.left,left);
    this.top = Math.min(this.top,top);
    this.right = Math.max(this.right,right);
    this.bottom = Math.max(this.bottom,bottom);
  }

  around(x,y,rx,ry=rx) {
    this.include(x-rx,y-ry,x+rx,y+ry);
  }

  fit(c,width=c.canvas.width,height=c.canvas.height,left=0,top=0) {
    const drawFraction = 1-2*CFG.shop.previewPadding;
    const scale = drawFraction*Math.min(width/(this.right-this.left),height/(this.bottom-this.top));
    this.scale = scale;
    this.x = left+(width-(this.left+this.right)*scale)/2;
    this.y = top+(height-(this.top+this.bottom)*scale)/2;
    c.setTransform(scale,0,0,scale,this.x,this.y);
  }

  easeToward(frame,amount) {
    this.left = Math.min(frame.left,this.left+(frame.left-this.left)*amount);
    this.top = Math.min(frame.top,this.top+(frame.top-this.top)*amount);
    this.right = Math.max(frame.right,this.right+(frame.right-this.right)*amount);
    this.bottom = Math.max(frame.bottom,this.bottom+(frame.bottom-this.bottom)*amount);
  }
}

class Shop {
  constructor(elements, profile, matchRenderer, onChange) {
    this.el = elements;
    this.profile = profile;
    this.matchRenderer = matchRenderer;
    this.onChange = onChange;
    this.scene = createGoalPreview();
    this.idle = new Player(0);
    this.thumbnailPlayer = new Player(0);
    this.setPreviewStance(this.thumbnailPlayer);
    this.bounds = new ShopFrame();
    this.goalFrame = new ShopFrame();
    this.runner = new Player(0);
    this.tumbler = new Player(0);
    this.reviewPoses = [this.idle,this.runner,this.tumbler];
    this.bot = new Player(1);
    this.ball = new Ball();
    this.runCommand = newCommand();
    this.runCommand.move = 1;
    this.cards = new Map();
    this.tabs = new Map();
    this.thumbnailObserver = new ResizeObserver(entries => {
      for (const {target} of entries) {
        const item = SHOP_ITEMS.get(target.closest('.shop-item').dataset.item);
        this.drawThumbnail(target,item);
      }
    });
    for (const [category,name] of Object.entries(SHOP_CATEGORIES)) {
      const tab = document.createElement('button');
      tab.className = 'menu-button';
      tab.textContent = name;
      tab.addEventListener('click', () => this.selectCategory(category));
      this.tabs.set(category,tab);
      elements['shop-tabs'].append(tab);
    }
    elements['shop-action'].addEventListener('click', () => this.act());
    elements['shop-replay'].addEventListener('click', () => this.replay(true));
    bindPitchScroll(elements['shop-scroll'],'.shop-item');
  }

  open(review) {
    const el = this.el;
    this.review = review;
    el['shop-title'].textContent = review ? 'Item review' : 'Shop';
    el['shop-card'].classList.toggle('shop-review',review);
    el['shop-inspection'].hidden = !review;
    el['shop-action'].hidden = review;
    el['shop-coins'].parentElement.hidden = review;
    if (!this.renderer) {
      const canvas = el['shop-preview'];
      this.renderer = new Renderer(canvas,this.matchRenderer.game,false,this.matchRenderer.goalSprites,true);
      new ResizeObserver(() => this.renderer.resize()).observe(canvas);
    }
    this.selectCategory('explosion');
  }

  selectCategory(category) {
    this.category = category;
    for (const [key,tab] of this.tabs) tab.setAttribute('aria-pressed',String(key === category));
    this.thumbnailObserver.disconnect();
    this.cards.clear();
    const grid = this.el['shop-grid'];
    grid.replaceChildren();
    for (const item of SHOP_ITEMS.values()) {
      if (item.category !== category) continue;
      const card = document.createElement('button');
      card.className = 'shop-item';
      card.dataset.item = item.id;
      card.innerHTML = '<span class="shop-thumb"><canvas aria-hidden="true"></canvas></span>'+
        '<strong></strong><span class="shop-tags"><span class="shop-rarity"></span></span><span class="shop-state"></span>';
      const rarity = card.querySelector('.shop-rarity');
      rarity.dataset.rarity = item.rarity;
      rarity.textContent = SHOP_RARITIES[item.rarity];
      if (item.effect) {
        const effect = document.createElement('span');
        effect.className = 'shop-effect';
        effect.textContent = item.effect;
        rarity.after(effect);
      }
      card.querySelector('strong').textContent = item.name;
      card.addEventListener('click', () => this.select(item));
      this.cards.set(item.id,card);
      grid.append(card);
      this.thumbnailObserver.observe(card.querySelector('canvas'));
    }
    this.el['shop-scroll'].scrollTop = 0;
    this.select(SHOP_ITEMS.get(this.profile.loadout[category]));
  }

  select(item) {
    this.item = item;
    this.cancelConfirm();
    this.el['shop-feedback'].textContent = '';
    this.el['shop-item-name'].textContent = item.name;
    const rarity = this.el['shop-item-rarity'];
    rarity.dataset.rarity = item.rarity;
    rarity.textContent = SHOP_RARITIES[item.rarity];
    this.el['shop-item-price'].textContent = item.price ? `${item.price.toLocaleString()} coins` : 'Free';
    this.el['shop-replay'].hidden = item.category !== 'explosion';
    this.previewLoadout = {...this.profile.loadout,[item.category]:item.id};
    this.poseTime = this.runDebt = 0;
    this.runner.reset();
    this.tumbler.reset();
    this.replay(!this.renderer.motion.matches);
    this.paint();
  }

  paint() {
    const balance = this.profile.coinBalance, loadout = this.profile.loadout;
    this.el['shop-coins'].textContent = balance.toLocaleString();
    let count = 0;
    for (const [id,card] of this.cards) {
      const item = SHOP_ITEMS.get(id), owned = this.profile.ownsCosmetic(id);
      count += Number(owned);
      card.setAttribute('aria-pressed',String(item === this.item));
      const state = card.querySelector('.shop-state');
      if (id === loadout[this.category]) state.textContent = 'Equipped';
      else if (owned) state.textContent = 'Owned';
      else {
        const icon = document.createElement('span');
        icon.className = 'coin-icon';
        icon.setAttribute('aria-hidden','true');
        state.replaceChildren(icon,' '+item.price.toLocaleString());
        state.setAttribute('aria-label',item.price.toLocaleString()+' coins');
        continue;
      }
      state.removeAttribute('aria-label');
    }
    this.el['shop-owned'].textContent = `${count} of ${this.cards.size} owned`;
    this.paintAction();
  }

  paintAction() {
    const item = this.item, action = this.el['shop-action'];
    if (!item) return;
    const equipped = this.profile.loadout[item.category] === item.id;
    const isDefault = item.id === DEFAULT_LOADOUT[item.category];
    const short = Math.max(0,item.price-this.profile.coinBalance);
    action.disabled = (equipped && isDefault) || (!this.profile.ownsCosmetic(item.id) && short > 0);
    if (equipped) action.textContent = isDefault ? 'Equipped' : 'Unequip';
    else if (this.profile.ownsCosmetic(item.id)) action.textContent = 'Equip';
    else if (short) action.textContent = `${short.toLocaleString()} more coins needed`;
    else action.textContent = this.confirmTimer ? 'Confirm' : 'Buy';
  }

  cancelConfirm() {
    clearTimeout(this.confirmTimer);
    this.confirmTimer = null;
    this.paintAction();
  }

  async act() {
    const {item,profile} = this;
    if (this.review || this.pending || this.el['shop-action'].disabled) return;
    const owned = profile.ownsCosmetic(item.id);
    let purchase;
    if (owned) {
      const id = profile.loadout[item.category] === item.id ? DEFAULT_LOADOUT[item.category] : item.id;
      this.pending = true;
      await profile.equipCosmetic(id);
    } else if (!this.confirmTimer) {
      this.confirmTimer = setTimeout(() => this.cancelConfirm(),CFG.shop.confirmTime);
      this.paintAction();
      return;
    } else {
      this.pending = true;
      purchase = await profile.buyCosmetic(item.id);
    }
    this.pending = false;
    this.cancelConfirm();
    this.onChange(purchase?.unlocked);
    this.paint();
    if (purchase) {
      this.el['shop-feedback'].textContent = item.name+' purchased';
      if (!this.renderer.motion.matches) this.cards.get(item.id).animate([
        {boxShadow:'inset 0 0 0 3px #b8db88'}, {boxShadow:'inset 0 0 0 1px #b8db8800'}
      ],{duration:380,easing:'ease-out'});
    }
  }

  replay(play) {
    if (this.item.category !== 'explosion') return;
    const scene = this.scene;
    startGoalPreview(scene,equippedExplosion(this.item.id),0,CFG.goal.affected,this.renderer.motion.matches,this.previewLoadout);
    for (let i=0; i<2; i++) {
      const player = scene.players[i];
      player.x = CFG.W*(i ? .83 : .66);
      player.makePose();
      player.pose.set(player.target);
    }
    scene.phase = play ? 'goal' : 'countdown';
    this.goalFrameReady = false;
    this.loopAge = play ? 0 : Infinity;
    this.goalDebt = 0;
  }

  draw(dt,now) {
    const renderer = this.renderer;
    if (!renderer.canvas.clientWidth) return;
    const still = renderer.motion.matches;
    this.poseTime += still ? 0 : Math.min(dt,CFG.step*CFG.maxSteps);
    if (this.item.category === 'explosion') {
      this.loopAge += dt;
      if (!still && this.loopAge >= CFG.shop.previewPeriod) this.replay(true);
      if (this.scene.phase === 'goal') {
        // Keep the original wall-clock goal timeline while bounding fixed-step work.
        const cap = CFG.step*CFG.maxSteps;
        const total = this.goalDebt+dt;
        this.goalDebt = Math.min(total,cap);
        let extra = Math.max(0,total-cap);
        while (this.goalDebt+Number.EPSILON >= CFG.step) {
          this.goalDebt -= CFG.step;
          if (this.scene.celebration.advance(this.scene,CFG.step,CFG.step+extra)) {
            this.scene.phase = 'countdown';
            break;
          }
          extra = 0;
        }
      }
      if (this.review) renderer.draw(dt,now,this.scene);
      else this.drawExplosion(dt,now);
    } else {
      this.poseSamples(dt);
      if (!this.review) this.drawLoadout();
    }
    if (this.review) this.drawReview(dt);
  }

  playerBounds(frame,p,hat,portrait=false) {
    const a = p.pose, art = CFG.dollArt;
    const squash = clamp(p.squash/CFG.pose.maxSquash,0,1)*art.squash+p.impact*art.impact;
    const stretch = p.follow/CFG.player.kickFollow*art.stretch;
    const upright = p.state === 'active' ? 1 : clamp(p.blendTime/CFG.ragdoll.blendTime,0,1);
    const feetY = p.y+p.radius+p.halfSegment;
    const anchorY = a[5]+(feetY-a[5])*upright;
    const sx = art.scale*p.bodyScale*(1+squash*.8-stretch*.35);
    const sy = art.scale*p.bodyScale*(1-squash+stretch);
    const angle = Math.atan2(a[0]-a[2],a[3]-a[1]);
    const r = DAY_ART.headRadius;
    const headX = a[4]+(a[2]+Math.sin(angle)*r-a[4])*sx;
    const headY = anchorY+(a[3]-Math.cos(angle)*r-anchorY)*sy;
    frame.around(headX,headY,(r+1)*sx,(r+1)*sy);
    if (hat && hat !== 'none') {
      // Enclose the brim, headband tails and tallest pom through head lag and hat sway.
      const top = hat === 'party' ? -26 : hat === 'top' || hat === 'crown' ? -23 : -20;
      const width = hat === 'cap' || hat === 'headband' ? 17 : 12;
      const center = (top+4)/2, halfHeight = 4-center;
      const sin = Math.sin(angle), cos = Math.cos(angle);
      frame.around(headX-center*sin*sx,headY+center*cos*sy,
        (Math.abs(cos)*width+Math.abs(sin)*halfHeight)*sx,
        (Math.abs(sin)*width+Math.abs(cos)*halfHeight)*sy);
    }
    const stroke = (DAY_ART.limbWidth+1.7)/2;
    const shoulderY = anchorY+(a[3]-anchorY)*sy;
    const bottom = shoulderY+8*sy;
    for (let i=2; i<(portrait ? 14 : a.length); i+=2) {
      if (portrait && i === 4) continue;
      const x = a[4]+(a[i]-a[4])*sx, y = anchorY+(a[i+1]-anchorY)*sy;
      frame.include(x-stroke*sx,y-stroke*sy,x+stroke*sx,portrait ? Math.min(bottom,y+stroke*sy) : y+stroke*sy);
    }
    return bottom;
  }

  setPreviewStance(player) {
    const a = player.pose, r = player.radius;
    // Rest both arms and plant both feet while preserving the animated head and torso.
    for (let i=0; i<2; i++) {
      const side = i*2-1, arm = 6+i*4, leg = 14+i*4;
      a[arm] = a[2]+side*r*.67;
      a[arm+1] = a[3]+r*.58;
      a[arm+2] = a[2]+side*r*.82;
      a[arm+3] = a[3]+r*1.27;
      a[leg] = a[4]+side*r*.44;
      a[leg+1] = (a[5]+a[leg+3])/2;
      a[leg+2] = a[4]+side*r*.59;
    }
  }

  drawLoadout() {
    const {renderer,ball,idle,previewLoadout,bounds} = this;
    const c = renderer.ctx;
    const {width,height} = renderer.canvas;
    const inset = this.item.category === 'hats' ? Math.min(height*.82,width*.35) : 0;
    bounds.reset();
    this.playerBounds(bounds,idle,previewLoadout.hats);
    bounds.around(idle.x,CFG.floor+2,22,4.6);
    bounds.around(ball.x,ball.y,CFG.ball.radius);
    bounds.around(ball.x,CFG.floor+2,CFG.ball.radius*.92,3);
    c.save();
    bounds.fit(c,width-inset,height);
    this.drawPreviewPitch(c,bounds);
    this.drawPreviewPlayer(c,idle,previewLoadout);
    renderer.oval(c,ball.x,CFG.floor+2,CFG.ball.radius*.92,3,'#24372b60');
    renderer.ball(c,ball,previewLoadout.balls);
    c.restore();
    if (inset) {
      const gap = Math.min(inset*.08,(height-inset)/2);
      const size = inset-2*gap, x = width-inset+gap, y = (height-size)/2;
      c.save();
      c.beginPath();
      c.roundRect(x,y,size,size,size*.07);
      c.fillStyle = '#252f31';
      c.fill();
      this.drawPortrait(c,this.thumbnailPlayer,previewLoadout,size,size,x,y);
      c.restore();
    }
  }

  drawPreviewPitch(c,{scale,x,y}) {
    // Wide effects can travel past the goal line or above the stadium art.
    const left = -x/scale, top = -y/scale;
    const width = c.canvas.width/scale, height = c.canvas.height/scale;
    c.fillStyle = '#adcce0';
    c.fillRect(left,top,width,height);
    c.fillStyle = '#648865';
    c.fillRect(left,290,width,Math.max(0,top+height-290));
    const back = this.renderer.back, right = left+width, stands = back.height*290/CFG.H;
    c.drawImage(back,0,0,CFG.W,CFG.H);
    if (left < 0) c.drawImage(back,0,0,1,stands,left,0,-left,290);
    if (right > CFG.W) c.drawImage(back,back.width-1,0,1,stands,CFG.W,0,right-CFG.W,290);
  }

  drawPreviewPlayer(c,p,loadout,tint) {
    this.renderer.oval(c,p.pose[4],CFG.floor+2,22,4.6,'#24372b60');
    this.renderer.doll(c,p,0,0,CFG.W,false,tint,loadout);
  }

  drawExplosion(dt,now) {
    const {renderer,scene,bounds,goalFrame} = this;
    const {players,ball,loadout} = scene;
    const goal = scene.phase === 'goal' ? scene.celebration : null;
    bounds.reset();
    bounds.include(CFG.W-CFG.goalDepth-2,CFG.floor-CFG.goalHeight-2,CFG.W-CFG.rearPost+2,CFG.floor+2);
    bounds.around(ball.x,ball.y,CFG.ball.radius);
    for (const p of players) {
      this.playerBounds(bounds,p,p.side === 0 ? loadout.hats : null);
      bounds.around(p.pose[4],CFG.floor+2,22,4.6);
    }
    if (goal) this.explosionBounds(bounds,goal,players);

    // Widen immediately to contain new artwork. Ease back in when it fades or moves.
    if (this.goalFrameReady) goalFrame.easeToward(bounds,1-Math.exp(-dt*CFG.shop.frameReturn));
    else {
      goalFrame.reset();
      goalFrame.include(bounds.left,bounds.top,bounds.right,bounds.bottom);
    }
    this.goalFrameReady = true;
    const c = renderer.ctx;
    c.save();
    goalFrame.fit(c);
    this.drawPreviewPitch(c,goalFrame);
    for (const p of players) this.drawPreviewPlayer(c,p,p.side === 0 ? loadout : null,goal?.actors[p.side].tint);
    renderer.ball(c,ball,loadout.balls);
    if (goal) renderer.drawCelebration(c,goal,players,now);
    c.restore();
  }

  explosionBounds(frame,goal,players) {
    // Enclose the shared renderer's live geometry. Flashes already fill the pane.
    const dir = goal.dir;
    for (let i=0; i<goal.effectCount; i++) {
      const {event,x,y,start} = goal.effects[i];
      const t = (goal.age-start)/event.life, fade = 1-t;
      const {type,radius:r,width:w} = event;
      if (type === 'ring') frame.around(x,y,10+r*(1-fade*fade)+Math.max(1,w*fade)/2);
      else if (type === 'crack') {
        const edge = x+dir*r*Math.min(1,t*8)*1.08;
        frame.include(Math.min(x,edge)-w,y-4-w,Math.max(x,edge)+w,y+47+w);
      } else if (type === 'bolt') frame.include(x-33-w,-8-w,x+33+w,y+12+w);
      else if (type === 'streak') frame.around(x,y,r*((.13+t*.66)*1.28+.22*fade)+w);
      else if (type === 'meteor') {
        const bx = x+dir*198*(1-t*t), by = y-(y+140)*(1-t*t);
        frame.around(bx,by,r);
        frame.around(bx+dir*91,by-185,r*.37);
      } else if (type === 'vortex') {
        const size = r*Math.min(1,t*8,fade*9);
        frame.around(x+dir*size*.26,y,size+1+w/2,size*.71+1+w/2);
      } else if (type === 'wave') {
        const edge = x+dir*t*r;
        frame.include(Math.min(x,edge-w*.52)-5,y-w-5,Math.max(x,edge+w*.52)+5,y+5);
      } else if (type === 'cloud') {
        const size = r*Math.min(1,.24+3.3*t);
        const cx = x+dir*size*.46;
        frame.include(cx-size*.9,y-size*(.96+.91*Math.sqrt(t)),cx+size*.9,y+size*.28);
      }
    }
    for (let i=0; i<goal.particleCount; i++) {
      const p = goal.particles[i], event = p.event, t = goal.age-p.start, progress = t/p.life;
      let x = p.x+p.vx*t, y = p.y+p.vy*t+event.gravity*t*t*.5;
      if (event.flow === 'inward') {
        const r = p.radius*(1-progress)**1.4, a = p.angle+t*(2.5+event.speed*.024);
        x = p.x+Math.cos(a)*r;
        y = p.y+Math.sin(a)*r*.68;
      }
      const size = p.size*(event.shape === 'smoke' ? .55+1.2*progress : event.shape === 'flame' ? 1.15-.55*progress : 1);
      if (x+size < 0 || x-size > CFG.W || y+size < 0 || y-size > CFG.H) continue;
      frame.around(x,y,size/2);
    }
    if (goal.style.player?.type === 'freeze') {
      for (const p of players) {
        if (goal.actors[p.side].stage !== 'held') continue;
        const x = p.pose[4], y = p.pose[1], s = p.bodyScale;
        frame.include(x-25*s,y-21*s,x+28*s,y+62*s);
      }
    }
  }

  poseSamples(dt) {
    const t = this.poseTime, still = this.renderer.motion.matches;
    const ballFocus = this.item.category === 'balls';
    this.idle.x = CFG.W/2-(this.review ? 59 : ballFocus ? 24 : 12);
    this.idle.breath = t*3;
    this.idle.lean = Math.sin(t*3)*2;
    this.idle.head = -this.idle.lean*.55;
    this.idle.makePose();
    this.idle.pose.set(this.idle.target);
    this.ball.x = this.review ? CFG.W/2+(ballFocus ? 0 : 12) :
      this.idle.x+(this.item.category === 'stickman' ? 44 : 34);
    this.ball.y = CFG.floor-CFG.ball.radius-(this.review ? Math.abs(Math.sin(t*3))*20 : 0);
    this.ball.angle = t*2.5;
    if (!this.review) {
      this.setPreviewStance(this.idle);
      return;
    }
    this.bot.x = CFG.W/2+69;
    this.bot.makePose();
    this.bot.pose.set(this.bot.target);
    this.runDebt += Math.min(dt,CFG.maxSteps*CFG.step);
    while (this.runDebt >= CFG.step) {
      this.runDebt -= CFG.step;
      this.runner.x = this.idle.x-15;
      this.runCommand.move = Math.floor(this.poseTime/1.3)%2 ? -1 : 1;
      this.runner.step(this.runCommand,CFG.step);
      this.runner.syncPose(CFG.step);
      if (this.tumbler.state === 'active' || this.tumbler.pose[4] > CFG.W/2+70) {
        this.tumbler.reset();
        this.tumbler.x = this.idle.x-20;
        this.tumbler.makePose();
        this.tumbler.pose.set(this.tumbler.target);
        this.tumbler.hit(420,1);
      }
      if (!still || this.tumbler.downTime > .48) {
        this.tumbler.step(this.scene.celebration.idleCommand,CFG.step);
        this.tumbler.syncPose(CFG.step);
      }
    }
  }

  drawSample(c,x,y,w,h,scale,player,review,primaryOnly = false) {
    const renderer = this.renderer;
    const ballFocus = this.item.category === 'balls';
    const targetX = primaryOnly && !ballFocus ? player.x : CFG.W/2;
    const showPlayer = !primaryOnly || !ballFocus, showBall = !primaryOnly || ballFocus;
    const floorLine = review ? .80 : primaryOnly && this.item.category === 'hats' ? .97 : ballFocus ? .69 : .86;
    c.save();
    c.beginPath();
    c.rect(x,y,w,h);
    c.clip();
    c.translate(x+w/2,y+h*floorLine);
    c.scale(scale,scale);
    c.translate(-targetX,-CFG.floor);
    c.drawImage(renderer.back,0,0,CFG.W,CFG.H);
    if (showPlayer) renderer.oval(c,player.x,CFG.floor+2,22,4.6,'#24372b60');
    if (showBall) renderer.oval(c,this.ball.x,CFG.floor+2,CFG.ball.radius*.92,3,'#24372b60');
    if (review) {
      renderer.oval(c,this.bot.x,CFG.floor+2,22,4.6,'#24372b60');
      renderer.doll(c,this.bot,0,0,CFG.W,false);
    }
    if (showPlayer) renderer.doll(c,player,0,0,CFG.W,review,'',this.previewLoadout);
    if (showBall) renderer.ball(c,this.ball,this.previewLoadout.balls);
    c.restore();
  }

  drawReview(dt) {
    const canvas = this.el['shop-inspection'], renderer = this.renderer;
    const w = renderer.canvas.width, h = renderer.canvas.height, gap = 2;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const c = canvas.getContext('2d',{alpha:false});
    const left = Math.floor(w*.53), row = (h-2*gap)/3;
    const gameScale = Math.min(this.matchRenderer.scale,row/95,left/260,h/(4*108));
    c.fillStyle = '#222b2e';
    c.fillRect(0,0,w,h);
    if (this.item.category === 'explosion') {
      this.poseSamples(dt);
      // Show the timeline and a 4× crop centered on its live effect origin.
      const scene = this.scene, goal = scene.celebration;
      const source = renderer.canvas, full = Math.round(left*h/w), large = h-full-gap;
      c.drawImage(source,0,0,left,full);
      const scale = scene.renderScale/(4*gameScale);
      const width = left*scale, height = large*scale;
      const actorEffect = goal.style.player?.type;
      const spot = actorEffect === 'freeze' || actorEffect === 'levitate' || actorEffect === 'zap' ? scene.players[1].pose : null;
      const x = scene.renderX+(spot?.[0] ?? goal.x)*scene.renderScale;
      const y = scene.renderY+(spot?.[1] ?? goal.y)*scene.renderScale;
      c.drawImage(source,clamp(x-width*.68,0,w-width),clamp(y-height*.61,0,h-height),width,height,
        0,full+gap,left,large);
      this.reviewLabel(c,'4×',0,full+gap);
    } else {
      this.drawSample(c,0,0,left,h,gameScale*4,this.idle,false,true);
      this.reviewLabel(c,'4×',0,0);
    }
    for (let i=0; i<3; i++) {
      const y = i*(row+gap);
      this.drawSample(c,left+gap,y,w-left-gap,row,gameScale,this.reviewPoses[i],true);
      this.reviewLabel(c,SHOP_REVIEW_POSES[i],left+gap,y);
    }
  }

  reviewLabel(c,text,x,y) {
    const size = Math.round(Math.min(devicePixelRatio || 1,CFG.fx.dpr)*11);
    c.font = `700 ${size}px system-ui`;
    c.fillStyle = '#222b2e';
    c.fillRect(x+3,y+3,c.measureText(text).width+size,size*1.5);
    c.fillStyle = '#fff';
    c.fillText(text,x+3+size/2,y+3+size*1.1);
  }

  drawPortrait(c,player,loadout,width,height,x,y) {
    const frame = this.bounds;
    frame.reset();
    const bottom = this.playerBounds(frame,player,loadout.hats,true);
    frame.fit(c,width,height,x,y);
    c.beginPath();
    c.rect(frame.left,frame.top,frame.right-frame.left,bottom-frame.top);
    c.clip();
    this.renderer.doll(c,player,0,0,CFG.W,false,'',loadout);
  }

  drawThumbnail(canvas,item) {
    const dpr = Math.min(devicePixelRatio || 1,CFG.fx.dpr);
    canvas.width = Math.max(1,Math.round(canvas.clientWidth*dpr));
    canvas.height = Math.max(1,Math.round(canvas.clientHeight*dpr));
    const c = canvas.getContext('2d'), frame = this.bounds;
    frame.reset();
    if (item.category === 'explosion') {
      frame.around(0,0,21,18);
      frame.fit(c);
      fillCosmeticPath(c,item.art.mark,item.art.ink,'evenodd');
      fillCosmeticPath(c,item.art.detail,item.art.fill);
    } else if (item.category === 'balls') {
      frame.around(0,0,CFG.ball.radius);
      frame.fit(c);
      this.renderer.ball(c,{x:0,y:0,angle:-.35},item.id);
    } else if (item.category === 'hats') {
      this.drawPortrait(c,this.thumbnailPlayer,{stickman:this.profile.loadout.stickman,hats:item.id});
    } else {
      const player = this.thumbnailPlayer;
      this.playerBounds(frame,player);
      frame.fit(c);
      this.renderer.doll(c,player,0,0,CFG.W,false,'',{stickman:item.id});
    }
  }
}
