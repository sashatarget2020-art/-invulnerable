// === ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ ===
if (!window.THREE) {
    document.body.innerHTML = '<div class="load-error"><div><strong>Three.js не загрузился.</strong><br>Запустите проект через локальный сервер и проверьте файл vendor/three.r128.min.js.</div></div>';
    throw new Error('Three.js is not loaded');
}

const GAME = {
    started: false,
    paused: false,
    player: {
        hp: 100, maxHp: 100,
        level: 1, xp: 0, xpNext: 100,
        coins: 0, kills: 0,
        damage: 1, speed: 0.16, auraRange: 5,
        weapon: 'fist', // fist, sword, blaster
        blasterAmmo: 12, blasterMaxAmmo: 24,
        blasterMods: {
            speedLevel: 0,
            explosiveLevel: 0,
            multiShotLevel: 0
        }
    },
    cheats: {
        killAura: false, noCd: false, auraRange: 5,
        godMode: false, speedHack: false, instaKill: false
    },
    enemies: [],
    projectiles: [],
    pickups: [],
    particles: [],
    lastAttack: 0, attackCd: 300,
    bossTimer: 0, bossKills: 0,
    upgradeCosts: {
        damage: 10,
        speed: 15,
        ammo: 20
    }
};

// === THREE.JS SETUP ===
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1a2e);
scene.fog = new THREE.FogExp2(0x1a1a2e, 0.02);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth/window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const PLAYER_EYE_HEIGHT = 1.7;

// Свет
const ambient = new THREE.AmbientLight(0x404060); scene.add(ambient);
const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
dirLight.position.set(20, 30, 20); dirLight.castShadow = true;
scene.add(dirLight);

// Пол
const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshStandardMaterial({ color: 0x16213e, roughness: 0.9 })
);
floor.rotation.x = -Math.PI/2; floor.receiveShadow = true; scene.add(floor);

const grid = new THREE.GridHelper(200, 40, 0x0f3460, 0x1a1a2e);
grid.position.y = 0.01; scene.add(grid);

// Игрок
const player = {
    mesh: new THREE.Group(),
    pos: new THREE.Vector3(0, 0, 0),
    rot: new THREE.Euler(0, 0, 0, 'YXZ')
};

// Тело игрока
const pBody = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.6, 0.4), new THREE.MeshStandardMaterial({ color: 0x3498db }));
pBody.position.y = 0.8; pBody.castShadow = true; player.mesh.add(pBody);
const pHead = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), new THREE.MeshStandardMaterial({ color: 0xffdbac }));
pHead.position.y = 1.8; pHead.castShadow = true; player.mesh.add(pHead);
scene.add(player.mesh);
player.mesh.visible = false;
camera.position.set(player.pos.x, PLAYER_EYE_HEIGHT, player.pos.z);

const weaponView = new THREE.Group();
const weaponModels = {
    fist: createFistView(),
    sword: createSwordView(),
    blaster: createBlasterView()
};
Object.values(weaponModels).forEach(model => weaponView.add(model));
camera.add(weaponView);
scene.add(camera);

// === УПРАВЛЕНИЕ ===
const keys = {};
let isPointerLocked = false;
let mouseX = 0, mouseY = 0;
let animationStarted = false;
let weaponKick = 0;

document.addEventListener('keydown', e => {
    keys[e.code] = true;
    if(e.code === 'Digit1') buyUpgrade('damage');
    if(e.code === 'Digit2') buyUpgrade('speed');
    if(e.code === 'Digit3') buyUpgrade('ammo');
    if(e.code === 'KeyQ') cycleWeapon(-1);
    if(e.code === 'KeyE') cycleWeapon(1);
    if(e.code === 'KeyR') reloadBlaster();
    if(e.code === 'Insert') toggleCheatMenu();
    if(e.code === 'Escape') document.exitPointerLock?.();
});
document.addEventListener('keyup', e => keys[e.code] = false);

document.addEventListener('click', () => {
    if(!GAME.started) { startGame(); return; }
    if(!isPointerLocked) {
        const lockRequest = document.body.requestPointerLock?.();
        lockRequest?.catch?.(() => {});
        return;
    }
    attack();
});

document.addEventListener('pointerlockchange', () => {
    isPointerLocked = document.pointerLockElement === document.body;
});

document.addEventListener('mousemove', e => {
    if(isPointerLocked) {
        mouseX = e.movementX;
        mouseY = e.movementY;
    }
});

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// === ФУНКЦИИ ИГРЫ ===
function boxMesh(size, color, position, rotation = [0, 0, 0], emissive = 0x000000) {
    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(size[0], size[1], size[2]),
        new THREE.MeshStandardMaterial({ color, emissive, roughness: 0.65, metalness: 0.08 })
    );
    mesh.position.set(position[0], position[1], position[2]);
    mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    mesh.castShadow = true;
    return mesh;
}

function createFistView() {
    const fist = new THREE.Group();
    fist.name = 'fist';
    fist.add(boxMesh([0.22, 0.36, 0.22], 0xffc28a, [0.38, -0.34, -0.62], [-0.25, -0.1, 0.08]));
    fist.add(boxMesh([0.12, 0.12, 0.13], 0xffd09b, [0.24, -0.18, -0.78], [-0.25, -0.1, 0.08]));
    fist.add(boxMesh([0.12, 0.12, 0.13], 0xffd09b, [0.37, -0.18, -0.8], [-0.25, -0.1, 0.08]));
    fist.add(boxMesh([0.12, 0.12, 0.13], 0xffd09b, [0.5, -0.19, -0.79], [-0.25, -0.1, 0.08]));
    return fist;
}

function createSwordView() {
    const sword = new THREE.Group();
    sword.name = 'sword';
    sword.add(boxMesh([0.14, 0.14, 0.42], 0x2b2118, [0.42, -0.4, -0.55], [-0.7, 0.18, 0.08]));
    sword.add(boxMesh([0.62, 0.08, 0.12], 0xd39b35, [0.35, -0.18, -0.82], [-0.7, 0.18, 0.08], 0x332000));
    sword.add(boxMesh([0.18, 0.18, 0.16], 0xffd166, [0.35, -0.07, -0.94], [-0.7, 0.18, 0.08], 0x332000));
    sword.add(boxMesh([0.16, 0.08, 1.45], 0xc7f2ff, [0.21, 0.34, -1.48], [-0.7, 0.18, 0.08], 0x37576b));
    sword.add(boxMesh([0.04, 0.1, 1.48], 0xffffff, [0.16, 0.35, -1.5], [-0.7, 0.18, 0.08], 0x3c5f78));
    sword.add(boxMesh([0.2, 0.1, 0.18], 0xeafcff, [0.06, 0.92, -2.24], [-0.7, 0.18, 0.08], 0x3c5f78));
    return sword;
}

function createBlasterView() {
    const blaster = new THREE.Group();
    blaster.name = 'blaster';
    blaster.add(boxMesh([0.22, 0.26, 0.64], 0x1c2330, [0.34, -0.28, -0.74], [-0.12, 0, 0], 0x05080f));
    blaster.add(boxMesh([0.18, 0.3, 0.28], 0x2d3748, [0.34, -0.42, -0.52], [0.4, 0, 0], 0x05080f));
    blaster.add(boxMesh([0.16, 0.16, 0.48], 0x11d9ff, [0.34, -0.22, -1.12], [-0.12, 0, 0], 0x006d80));
    blaster.add(boxMesh([0.08, 0.22, 0.1], 0xfffb8f, [0.34, -0.2, -1.38], [-0.12, 0, 0], 0x777000));
    const leftBarrel = boxMesh([0.1, 0.1, 0.38], 0x11d9ff, [0.2, -0.2, -1.08], [-0.12, 0.08, 0], 0x006d80);
    const rightBarrel = boxMesh([0.1, 0.1, 0.38], 0x11d9ff, [0.48, -0.2, -1.08], [-0.12, -0.08, 0], 0x006d80);
    leftBarrel.name = 'leftBarrel';
    rightBarrel.name = 'rightBarrel';
    leftBarrel.visible = false;
    rightBarrel.visible = false;
    blaster.add(leftBarrel, rightBarrel);
    return blaster;
}

function syncCamera() {
    player.mesh.position.copy(player.pos);
    camera.position.set(player.pos.x, player.pos.y + PLAYER_EYE_HEIGHT, player.pos.z);
    camera.rotation.copy(player.rot);
}

function startGame() {
    if(GAME.started) return;
    document.getElementById('menu').style.display = 'none';
    document.body.classList.add('playing');
    GAME.started = true;
    GAME.paused = false;
    if(GAME.enemies.length === 0) spawnEnemies(10);
    document.body.requestPointerLock?.()?.catch?.(() => {});
    updateHUD();
}

function selectWeapon(weapon) {
    GAME.player.weapon = weapon;
    document.querySelectorAll('.slot').forEach(s => s.classList.remove('active'));
    if(weapon === 'fist') document.getElementById('slot1').classList.add('active');
    if(weapon === 'sword') document.getElementById('slot2').classList.add('active');
    if(weapon === 'blaster') document.getElementById('slot3').classList.add('active');
    showWeapon(weapon);
    updateCrosshair();
}

function cycleWeapon(direction) {
    const weapons = ['fist', 'sword', 'blaster'];
    const current = weapons.indexOf(GAME.player.weapon);
    const next = (current + direction + weapons.length) % weapons.length;
    selectWeapon(weapons[next]);
}

function showWeapon(weapon) {
    Object.entries(weaponModels).forEach(([name, model]) => {
        model.visible = name === weapon;
    });
    applyWeaponModVisuals();
}

function updateCrosshair() {
    const ch = document.getElementById('crosshair');
    if(GAME.player.weapon === 'blaster') {
        ch.style.borderColor = GAME.player.blasterAmmo > 0 ? '#ffd700' : '#ff3333';
    } else {
        ch.style.borderColor = '#ffffff';
    }
}

function showHitMarker() {
    const marker = document.getElementById('hit-marker');
    if(!marker) return;
    marker.classList.remove('active');
    void marker.offsetWidth;
    marker.classList.add('active');
    setTimeout(() => marker.classList.remove('active'), 90);
}

function updateWeaponView() {
    weaponKick *= 0.78;
    weaponView.position.z = weaponKick;
    weaponView.position.y = Math.sin(Date.now() * 0.008) * 0.008;
}

function getProjectileColor() {
    if(GAME.player.blasterMods.explosiveLevel > 0) return 0xff8a00;
    if(GAME.player.blasterMods.speedLevel >= 3) return 0xfffb8f;
    if(GAME.player.blasterMods.speedLevel > 0) return 0x55ffcc;
    return 0x19f7ff;
}

function applyWeaponModVisuals() {
    const blaster = weaponModels.blaster;
    if(!blaster) return;
    const color = getProjectileColor();
    blaster.traverse(part => {
        if(part.isMesh && part.material?.emissive) {
            part.material.emissive.setHex(part.name?.includes('Barrel') ? color : 0x05080f);
        }
    });
    const left = blaster.getObjectByName('leftBarrel');
    const right = blaster.getObjectByName('rightBarrel');
    if(left) left.visible = GAME.player.blasterMods.multiShotLevel >= 1;
    if(right) right.visible = GAME.player.blasterMods.multiShotLevel >= 2;
    blaster.scale.setScalar(1 + GAME.player.blasterMods.speedLevel * 0.03 + GAME.player.blasterMods.explosiveLevel * 0.04);
}

function reloadBlaster() {
    if(GAME.player.weapon === 'blaster') {
        GAME.player.blasterAmmo = GAME.player.blasterMaxAmmo;
        createParticle(player.pos, 0x00ff00, 20);
        updateCrosshair();
        updateHUD();
    }
}

function attack() {
    if(!GAME.started || GAME.paused) return;
    const now = Date.now();
    const cd = GAME.cheats.noCd ? 50 : GAME.attackCd;
    
    if(now - GAME.lastAttack < cd) return;
    GAME.lastAttack = now;
    weaponKick = 0.12;

    if(GAME.player.weapon === 'blaster') {
        if(GAME.player.blasterAmmo <= 0) return;
        GAME.player.blasterAmmo--;
        shootBlaster();
        updateCrosshair();
        updateHUD();
    } else {
        // Ближний бой
        const range = GAME.player.weapon === 'sword' ? 4 : 2.5;
        const damage = GAME.player.weapon === 'sword' ? GAME.player.damage * 2 : GAME.player.damage;
        
        GAME.enemies.forEach(enemy => {
            const dist = player.pos.distanceTo(enemy.mesh.position);
            if(dist < range) {
                const dir = enemy.mesh.position.clone().sub(player.pos).normalize();
                const lookDir = new THREE.Vector3(0, 0, -1).applyEuler(player.rot);
                if(dir.dot(lookDir) > 0.5) {
                    hitEnemy(enemy, damage);
                }
            }
        });
        
        // Визуальный эффект удара
        createParticle(player.pos.clone().add(new THREE.Vector3(0,1,-1).applyEuler(player.rot)), 0xffffff, 10);
    }
}

function shootBlaster() {
    const level = GAME.player.blasterMods.multiShotLevel;
    const offsets = level >= 2 ? [-0.18, 0, 0.18] : level === 1 ? [-0.12, 0.12] : [0];
    offsets.forEach(offset => shootProjectile(offset));
}

function shootProjectile(yawOffset = 0) {
    const projectileColor = getProjectileColor();
    const size = 0.22 + GAME.player.blasterMods.speedLevel * 0.025 + GAME.player.blasterMods.explosiveLevel * 0.035;
    const geo = new THREE.SphereGeometry(size, 12, 12);
    const mat = new THREE.MeshBasicMaterial({ color: projectileColor });
    const proj = new THREE.Mesh(geo, mat);
    proj.position.copy(player.pos).add(new THREE.Vector3(0, 1.5, 0));
    const glow = new THREE.PointLight(projectileColor, 1.2 + GAME.player.blasterMods.speedLevel * 0.35, 4 + GAME.player.blasterMods.explosiveLevel);
    proj.add(glow);
    
    const aim = new THREE.Euler(player.rot.x, player.rot.y + yawOffset, 0, 'YXZ');
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(aim).normalize();
    const speed = 0.65 + GAME.player.blasterMods.speedLevel * 0.12;
    proj.userData = {
        vel: dir.multiplyScalar(speed),
        damage: GAME.player.damage,
        life: 80,
        explosiveRadius: GAME.player.blasterMods.explosiveLevel > 0 ? 2.4 + GAME.player.blasterMods.explosiveLevel * 1.0 : 0,
        color: projectileColor
    };
    
    scene.add(proj);
    GAME.projectiles.push(proj);
    createParticle(proj.position, projectileColor, 5 + GAME.player.blasterMods.speedLevel * 2);
}

function getEnemyCenter(enemy) {
    return enemy.mesh.position.clone().add(new THREE.Vector3(0, 1.15, 0));
}

function hitEnemy(enemy, damage) {
    if(GAME.cheats.instaKill) damage = 999;
    
    enemy.hp -= damage;
    showHitMarker();
    enemy.mesh.children[0].material.emissive = new THREE.Color(0xff0000);
    setTimeout(() => { if(enemy.mesh.children[0]) enemy.mesh.children[0].material.emissive = new THREE.Color(0x000000); }, 100);
    
    // Отбрасывание
    const knockback = enemy.mesh.position.clone().sub(player.pos).normalize().multiplyScalar(0.5);
    enemy.mesh.position.add(knockback);
    
    // Частицы крови
    createParticle(enemy.mesh.position.clone().add(new THREE.Vector3(0,1,0)), 0xaa0000, 15);
    
    if(enemy.hp <= 0) {
        killEnemy(enemy);
    }
}

function explodeProjectile(projectile) {
    const radius = projectile.userData.explosiveRadius;
    createExplosionEffect(projectile.position, radius);
    createParticle(projectile.position, 0xff8a00, 28 + Math.floor(radius * 8));
    createParticle(projectile.position, 0xfffb8f, 18 + Math.floor(radius * 5));
    GAME.enemies.forEach(enemy => {
        if(enemy.hp <= 0) return;
        const dist = getEnemyCenter(enemy).distanceTo(projectile.position);
        if(dist <= radius) {
            const falloff = 1 - dist / radius;
            const damage = Math.max(1, Math.ceil(projectile.userData.damage * (0.65 + falloff)));
            hitEnemy(enemy, damage);
        }
    });
}

function createExplosionEffect(pos, radius) {
    const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(1, 24, 16),
        new THREE.MeshBasicMaterial({
            color: 0xff8a00,
            transparent: true,
            opacity: 0.42,
            depthWrite: false
        })
    );
    sphere.position.copy(pos);
    scene.add(sphere);
    let frame = 0;
    const total = 18;
    const animateExplosion = () => {
        frame++;
        const t = frame / total;
        sphere.scale.setScalar(radius * t);
        sphere.material.opacity = 0.42 * (1 - t);
        if(frame < total) {
            requestAnimationFrame(animateExplosion);
        } else {
            scene.remove(sphere);
            sphere.geometry.dispose();
            sphere.material.dispose();
        }
    };
    animateExplosion();
}

function killEnemy(enemy) {
    // Награда
    const xpGain = enemy.isBoss ? 50 : 10;
    const coinGain = enemy.isBoss ? 20 : 3;
    
    GAME.player.xp += xpGain;
    GAME.player.coins += coinGain;
    GAME.player.kills++;
    
    if(enemy.isBoss) GAME.bossKills++;
    if(!enemy.isBoss && GAME.player.kills > 0 && GAME.player.kills % 10 === 0) {
        setTimeout(spawnBoss, 600);
    }
    
    // Уровень
    if(GAME.player.xp >= GAME.player.xpNext) {
        GAME.player.level++;
        GAME.player.xp -= GAME.player.xpNext;
        GAME.player.xpNext = Math.floor(GAME.player.xpNext * 1.5);
        GAME.player.maxHp += 10;
        GAME.player.hp = GAME.player.maxHp;
        createParticle(player.pos, 0xffd700, 50); // Золотой салют
        updateHUD();
    }
    
    // Монеты (визуал)
    for(let i=0; i<coinGain; i++) {
        setTimeout(() => spawnCoin(enemy.mesh.position), i*50);
    }
    if(enemy.isBoss || Math.random() < 0.35) {
        spawnAmmoPickup(enemy.mesh.position, enemy.isBoss ? 10 : 4 + Math.floor(Math.random() * 4));
    }
    if(enemy.isBoss || Math.random() < 0.18) {
        spawnModPickup(enemy.mesh.position);
    }
    
    // Респавн врага или босса
    if(enemy.isBoss) {
        // Босс не респавнится сразу
        setTimeout(() => {
            if(GAME.bossKills % 3 === 0) spawnBoss();
        }, 10000);
    } else {
        setTimeout(() => {
            enemy.hp = enemy.maxHp;
            const angle = Math.random() * Math.PI * 2;
            const distance = 18 + Math.random() * 22;
            enemy.mesh.position.set(
                player.pos.x + Math.sin(angle) * distance,
                0,
                player.pos.z + Math.cos(angle) * distance
            );
            enemy.mesh.rotation.set(0,0,0);
        }, 3000);
    }
    
    // Удаление меша босса при смерти
    if(enemy.isBoss) {
        scene.remove(enemy.mesh);
        GAME.enemies = GAME.enemies.filter(e => e !== enemy);
    }
    
    updateHUD();
}

function spawnCoin(pos) {
    const coin = document.createElement('div');
    coin.className = 'coin';
    const vec = pos.clone();
    vec.project(camera);
    const x = (vec.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-vec.y * 0.5 + 0.5) * window.innerHeight;
    coin.style.left = x + 'px';
    coin.style.top = y + 'px';
    document.body.appendChild(coin);
    
    // Сбор монеты
    setTimeout(() => {
        coin.remove();
        if(player.pos.distanceTo(pos) < 3) {
            // Уже собрано при спавне
        }
    }, 500);
}

function spawnAmmoPickup(pos, amount) {
    const pickup = new THREE.Group();
    pickup.userData = { type: 'ammo', amount };
    pickup.add(boxMesh([0.55, 0.28, 0.34], 0x111827, [0, 0.18, 0], [0, 0, 0], 0x071018));
    pickup.add(boxMesh([0.12, 0.34, 0.38], 0xfffb8f, [-0.16, 0.2, 0], [0, 0, 0], 0x665c00));
    pickup.add(boxMesh([0.12, 0.34, 0.38], 0xfffb8f, [0, 0.2, 0], [0, 0, 0], 0x665c00));
    pickup.add(boxMesh([0.12, 0.34, 0.38], 0xfffb8f, [0.16, 0.2, 0], [0, 0, 0], 0x665c00));
    pickup.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0, (Math.random() - 0.5) * 1.4));
    scene.add(pickup);
    GAME.pickups.push(pickup);
}

function spawnModPickup(pos) {
    const pickup = new THREE.Group();
    pickup.userData = { type: 'mod' };
    pickup.add(boxMesh([0.62, 0.62, 0.62], 0x7c3aed, [0, 0.34, 0], [0, 0, 0], 0x2d1168));
    pickup.add(boxMesh([0.36, 0.08, 0.66], 0xfffb8f, [0, 0.36, -0.02], [0, 0, 0], 0x665c00));
    pickup.add(boxMesh([0.08, 0.36, 0.66], 0xfffb8f, [0, 0.36, -0.02], [0, 0, 0], 0x665c00));
    pickup.add(boxMesh([0.18, 0.18, 0.08], 0xffffff, [0, 0.43, -0.34], [0, 0, 0], 0x333333));
    pickup.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 1.8, 0, (Math.random() - 0.5) * 1.8));
    scene.add(pickup);
    GAME.pickups.push(pickup);
}

function applyRandomBlasterMod() {
    const mods = [];
    if(GAME.player.blasterMods.speedLevel < 5) mods.push('speed');
    if(GAME.player.blasterMods.explosiveLevel < 4) mods.push('explosive');
    if(GAME.player.blasterMods.multiShotLevel < 2) mods.push('multi');
    if(mods.length === 0) {
        GAME.player.blasterAmmo = GAME.player.blasterMaxAmmo;
        updateHUD();
        return;
    }
    const mod = mods[Math.floor(Math.random() * mods.length)];
    if(mod === 'speed') {
        GAME.player.blasterMods.speedLevel = Math.min(5, GAME.player.blasterMods.speedLevel + 1);
        createParticle(player.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0x19f7ff, 26);
    }
    if(mod === 'explosive') {
        GAME.player.blasterMods.explosiveLevel = Math.min(4, GAME.player.blasterMods.explosiveLevel + 1);
        createParticle(player.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xff8a00, 30);
    }
    if(mod === 'multi') {
        GAME.player.blasterMods.multiShotLevel = Math.min(2, GAME.player.blasterMods.multiShotLevel + 1);
        createParticle(player.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xa78bfa, 30);
    }
    applyWeaponModVisuals();
    updateHUD();
}

function updatePickups() {
    for(let i = GAME.pickups.length - 1; i >= 0; i--) {
        const pickup = GAME.pickups[i];
        pickup.rotation.y += 0.04;
        pickup.position.y = Math.sin(Date.now() * 0.006 + i) * 0.08;
        if(player.pos.distanceTo(pickup.position) < 1.8) {
            if(pickup.userData.type === 'ammo') {
                GAME.player.blasterAmmo = Math.min(GAME.player.blasterMaxAmmo, GAME.player.blasterAmmo + pickup.userData.amount);
                createParticle(pickup.position.clone().add(new THREE.Vector3(0, 0.6, 0)), 0xfffb8f, 18);
                updateCrosshair();
                updateHUD();
            }
            if(pickup.userData.type === 'mod') {
                applyRandomBlasterMod();
            }
            scene.remove(pickup);
            GAME.pickups.splice(i, 1);
        }
    }
}

function toCssColor(color) {
    return '#' + color.toString(16).padStart(6, '0');
}

function createParticle(pos, color, count) {
    for(let i=0; i<count; i++) {
        const p = document.createElement('div');
        p.className = 'particle';
        p.style.width = (Math.random()*8+4) + 'px';
        p.style.height = p.style.width;
        p.style.background = `radial-gradient(circle, ${toCssColor(color)}, transparent)`;
        
        const vec = pos.clone();
        vec.project(camera);
        const x = (vec.x * 0.5 + 0.5) * window.innerWidth;
        const y = (-vec.y * 0.5 + 0.5) * window.innerHeight;
        p.style.left = x + 'px';
        p.style.top = y + 'px';
        
        document.body.appendChild(p);
        
        // Анимация
        const dx = (Math.random()-0.5)*100;
        const dy = (Math.random()-0.5)*100;
        let life = 30;
        
        const animateP = () => {
            if(life <= 0) { p.remove(); return; }
            p.style.left = (parseFloat(p.style.left) + dx/30) + 'px';
            p.style.top = (parseFloat(p.style.top) + dy/30 - 2) + 'px';
            p.style.opacity = life/30;
            life--;
            requestAnimationFrame(animateP);
        };
        animateP();
    }
}

function createBlockyEnemy(scale = 1, shirtColor = 0x2ecc71) {
    const g = new THREE.Group();
    g.mesh = g;

    const torso = boxMesh([0.82 * scale, 1.05 * scale, 0.42 * scale], shirtColor, [0, 1.08 * scale, 0], [0, 0, 0], 0x041f12);
    const head = boxMesh([0.58 * scale, 0.58 * scale, 0.58 * scale], 0xffcc99, [0, 1.9 * scale, 0]);
    const leftArm = boxMesh([0.26 * scale, 0.95 * scale, 0.3 * scale], 0xffcc99, [-0.58 * scale, 1.05 * scale, 0]);
    const rightArm = boxMesh([0.26 * scale, 0.95 * scale, 0.3 * scale], 0xffcc99, [0.58 * scale, 1.05 * scale, 0]);
    const leftLeg = boxMesh([0.32 * scale, 0.82 * scale, 0.32 * scale], 0x2f5597, [-0.22 * scale, 0.38 * scale, 0]);
    const rightLeg = boxMesh([0.32 * scale, 0.82 * scale, 0.32 * scale], 0x2f5597, [0.22 * scale, 0.38 * scale, 0]);
    const hair = boxMesh([0.62 * scale, 0.14 * scale, 0.62 * scale], 0x2b2118, [0, 2.24 * scale, 0]);
    const eyeL = boxMesh([0.08 * scale, 0.08 * scale, 0.025 * scale], 0x101010, [-0.14 * scale, 1.95 * scale, -0.3 * scale]);
    const eyeR = boxMesh([0.08 * scale, 0.08 * scale, 0.025 * scale], 0x101010, [0.14 * scale, 1.95 * scale, -0.3 * scale]);
    const mouth = boxMesh([0.22 * scale, 0.045 * scale, 0.025 * scale], 0x101010, [0, 1.78 * scale, -0.3 * scale]);

    g.add(torso, head, leftArm, rightArm, leftLeg, rightLeg, hair, eyeL, eyeR, mouth);
    return g;
}

function spawnEnemies(count) {
    for(let i=0; i<count; i++) {
        const colors = [0x2ecc71, 0xf59e0b, 0x3b82f6, 0xef4444, 0xa855f7];
        const g = createBlockyEnemy(1, colors[i % colors.length]);
        
        const column = i % 5;
        const row = Math.floor(i / 5);
        g.position.set((column - 2) * 4, 0, -12 - row * 7);
        g.hp = 3;
        g.maxHp = 3;
        g.isBoss = false;
        g.speed = 0.05;
        
        scene.add(g);
        GAME.enemies.push(g);
    }
}

function spawnBoss() {
    if(GAME.enemies.some(enemy => enemy.isBoss && enemy.hp > 0)) return;
    const g = createBlockyEnemy(2, 0xe74c3c);
    g.add(boxMesh([1.15, 0.18, 0.75], 0xffd700, [0, 4.6, 0], [0, 0, 0], 0x7a5b00));
    g.add(boxMesh([0.22, 0.42, 0.22], 0xffd700, [-0.42, 4.86, 0], [0, 0, 0], 0x7a5b00));
    g.add(boxMesh([0.22, 0.56, 0.22], 0xffd700, [0, 4.94, 0], [0, 0, 0], 0x7a5b00));
    g.add(boxMesh([0.22, 0.42, 0.22], 0xffd700, [0.42, 4.86, 0], [0, 0, 0], 0x7a5b00));
    const bossLight = new THREE.PointLight(0xff3333, 1.4, 8);
    bossLight.position.set(0, 3, 0);
    g.add(bossLight);
    
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(0, player.rot.y, 0));
    g.position.copy(player.pos).add(forward.multiplyScalar(24));
    g.hp = 45;
    g.maxHp = 45;
    g.isBoss = true;
    g.speed = 0.025;
    
    scene.add(g);
    GAME.enemies.push(g);
    createParticle(g.position.clone().add(new THREE.Vector3(0, 2.5, 0)), 0xff0000, 70);
}

// === УПРАВЛЕНИЕ ИГРОКОМ ===
function updatePlayer() {
    if(!GAME.started || GAME.paused) return;
    
    // Вращение камеры
    if(isPointerLocked && !GAME.cheats.killAura) {
        player.rot.y -= mouseX * 0.002;
        player.rot.x -= mouseY * 0.002;
        player.rot.x = Math.max(-1.5, Math.min(1.5, player.rot.x));
        camera.rotation.copy(player.rot);
        mouseX = 0;
        mouseY = 0;
    }
    
    // Движение
    const speed = (GAME.cheats.speedHack ? 0.3 : GAME.player.speed) * (keys['ShiftLeft'] ? 1.5 : 1);
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(0, player.rot.y, 0));
    const right = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, player.rot.y, 0));
    const move = new THREE.Vector3();
    
    if(keys['KeyW']) move.add(forward);
    if(keys['KeyS']) move.sub(forward);
    if(keys['KeyA']) move.sub(right);
    if(keys['KeyD']) move.add(right);
    if(move.lengthSq() > 0) {
        player.pos.add(move.normalize().multiplyScalar(speed));
    }
    
    // Границы
    player.pos.x = Math.max(-95, Math.min(95, player.pos.x));
    player.pos.z = Math.max(-95, Math.min(95, player.pos.z));
    
    syncCamera();
    
    // Сбор монет
    GAME.enemies.forEach(enemy => {
        if(enemy.hp <= 0 && player.pos.distanceTo(enemy.mesh.position) < 2) {
            // Монеты уже начислены при убийстве
        }
    });
}

// === AI ВРАГОВ ===
function updateEnemies() {
    GAME.enemies.forEach(enemy => {
        if(enemy.hp <= 0) return;
        
        const dist = enemy.mesh.position.distanceTo(player.pos);
        
        // Босс медленнее
        const speed = enemy.isBoss ? enemy.speed : 0.05;
        
        if(dist < 30 && dist > 2) {
            const dir = player.pos.clone().sub(enemy.mesh.position).normalize();
            enemy.mesh.position.add(dir.multiplyScalar(speed));
            enemy.mesh.lookAt(player.pos.x, 0, player.pos.z);
            enemy.mesh.rotateY(Math.PI);
        }
        
        // Атака игрока
        if(dist < 2 && !GAME.cheats.godMode) {
            GAME.player.hp -= enemy.isBoss ? 2 : 1;
            if(GAME.player.hp <= 0) gameOver();
            updateHUD();
        }
    });
}

// === СНАРЯДЫ ===
function updateProjectiles() {
    for(let i = GAME.projectiles.length - 1; i >= 0; i--) {
        const p = GAME.projectiles[i];
        p.position.add(p.userData.vel);
        p.userData.life--;
        
        // Попадание
        let hitTarget = null;
        GAME.enemies.forEach(enemy => {
            if(!hitTarget && enemy.hp > 0 && p.position.distanceTo(getEnemyCenter(enemy)) < 1.15) {
                hitTarget = enemy;
            }
        });
        
        if(hitTarget) {
            if(p.userData.explosiveRadius > 0) {
                explodeProjectile(p);
            } else {
                hitEnemy(hitTarget, p.userData.damage);
            }
        }
        
        if(p.userData.life <= 0 || hitTarget || p.position.y < 0) {
            scene.remove(p);
            GAME.projectiles.splice(i, 1);
        }
    }
}

// === KILL AURA ===
function updateKillAura() {
    if(!GAME.cheats.killAura) return;
    
    const range = GAME.cheats.auraRange;
    let target = null;
    let minDist = range;
    
    GAME.enemies.forEach(enemy => {
        if(enemy.hp <= 0) return;
        const d = player.pos.distanceTo(enemy.mesh.position);
        if(d < minDist) {
            minDist = d;
            target = enemy;
        }
    });
    
    if(target) {
        // Поворот к цели
        const dx = target.mesh.position.x - player.pos.x;
        const dz = target.mesh.position.z - player.pos.z;
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - player.rot.y;
        while(diff > Math.PI) diff -= Math.PI * 2;
        while(diff < -Math.PI) diff += Math.PI * 2;
        player.rot.y += diff * 0.2;
        camera.rotation.y = player.rot.y;
        
        // Атака
        const cd = GAME.cheats.noCd ? 50 : 200;
        if(Date.now() - GAME.lastAttack > cd) {
            if(GAME.player.weapon === 'blaster') {
                if(GAME.player.blasterAmmo > 0) {
                    GAME.player.blasterAmmo--;
                    shootBlaster();
                    GAME.lastAttack = Date.now();
                    updateCrosshair();
                    updateHUD();
                }
            } else {
                const dmg = GAME.player.weapon === 'sword' ? GAME.player.damage * 2 : GAME.player.damage;
                hitEnemy(target, dmg);
                GAME.lastAttack = Date.now();
            }
        }
    }
}

// === UI ===
function updateHUD() {
    document.getElementById('hp').textContent = GAME.player.hp;
    document.getElementById('level').textContent = GAME.player.level;
    document.getElementById('xp').textContent = GAME.player.xp;
    document.getElementById('xp-next').textContent = GAME.player.xpNext;
    document.getElementById('kills').textContent = GAME.player.kills;
    document.getElementById('coins').textContent = GAME.player.coins;
    document.getElementById('dmg-display').textContent = GAME.player.damage;
    document.getElementById('ammo-display').textContent = `${GAME.player.blasterAmmo}/${GAME.player.blasterMaxAmmo}`;
    document.getElementById('mod-display').textContent = getBlasterModText();
    document.getElementById('cost-damage').textContent = GAME.upgradeCosts.damage;
    document.getElementById('cost-speed').textContent = GAME.upgradeCosts.speed;
    document.getElementById('cost-ammo').textContent = GAME.upgradeCosts.ammo;
}

function getBlasterModText() {
    const mods = [];
    if(GAME.player.blasterMods.speedLevel > 0) mods.push(`SPD ${GAME.player.blasterMods.speedLevel}`);
    if(GAME.player.blasterMods.explosiveLevel > 0) mods.push(`BOOM ${GAME.player.blasterMods.explosiveLevel}`);
    if(GAME.player.blasterMods.multiShotLevel === 1) mods.push('DOUBLE');
    if(GAME.player.blasterMods.multiShotLevel >= 2) mods.push('TRIPLE');
    return mods.length ? mods.join(' + ') : 'None';
}

function toggleShop() {
    GAME.paused = !GAME.paused;
    document.getElementById('shop').style.display = GAME.paused ? 'block' : 'none';
    document.getElementById('crosshair').style.display = GAME.paused ? 'none' : 'block';
    if(GAME.paused) document.exitPointerLock();
}

function buyUpgrade(type, cost = GAME.upgradeCosts[type]) {
    if(!cost) return;
    if(GAME.player.coins >= cost) {
        GAME.player.coins -= cost;
        if(type === 'damage') GAME.player.damage++;
        if(type === 'speed') GAME.player.speed += 0.025;
        if(type === 'ammo') {
            GAME.player.blasterMaxAmmo += 4;
            GAME.player.blasterAmmo = Math.min(GAME.player.blasterMaxAmmo, GAME.player.blasterAmmo + 4);
        }
        if(type === 'range') {
            GAME.player.auraRange++;
            GAME.cheats.auraRange = GAME.player.auraRange;
            document.getElementById('rng-range').value = GAME.player.auraRange;
            document.getElementById('val-range').textContent = GAME.player.auraRange;
        }
        GAME.upgradeCosts[type] = cost + 10;
        createParticle(player.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xfffb8f, 16);
        updateCrosshair();
        updateHUD();
        
        // Обновить кнопки
        document.getElementById('btn-' + type)?.replaceChildren(String(GAME.upgradeCosts[type]) + ' 🪙');
    }
}

function toggleCheatMenu() {
    const m = document.getElementById('cheat-menu');
    m.style.display = m.style.display === 'none' ? 'block' : 'none';
}

// Привязка читов
document.getElementById('chk-killaura').addEventListener('change', e => GAME.cheats.killAura = e.target.checked);
document.getElementById('chk-nocd').addEventListener('change', e => GAME.cheats.noCd = e.target.checked);
document.getElementById('chk-god').addEventListener('change', e => GAME.cheats.godMode = e.target.checked);
document.getElementById('chk-speedhack').addEventListener('change', e => GAME.cheats.speedHack = e.target.checked);
document.getElementById('chk-insta').addEventListener('change', e => GAME.cheats.instaKill = e.target.checked);
document.getElementById('rng-range').addEventListener('input', e => {
    GAME.cheats.auraRange = parseInt(e.target.value);
    document.getElementById('val-range').textContent = e.target.value;
});

function gameOver() {
    GAME.started = false;
    GAME.paused = true;
    document.body.classList.remove('playing');
    document.getElementById('menu').style.display = 'block';
    document.getElementById('menu').innerHTML = `
        <h1>💀 GAME OVER 💀</h1>
        <p>Level: ${GAME.player.level} | Kills: ${GAME.player.kills}</p>
        <p>Coins: ${GAME.player.coins}</p>
        <button onclick="location.reload()">🔄 RESTART</button>
    `;
}

// === ГЛАВНЫЙ ЦИКЛ ===
function animate() {
    if(GAME.started && !GAME.paused) {
        updatePlayer();
        updateEnemies();
        updateProjectiles();
        updatePickups();
        updateKillAura();
    }
    updateWeaponView();
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
}

function startRenderLoop() {
    if(animationStarted) return;
    animationStarted = true;
    animate();
}

updateHUD();
updateCrosshair();
showWeapon(GAME.player.weapon);
syncCamera();
startRenderLoop();
