// ==========================================
// 1. RESOURCES CONFIG
// ==========================================
const MUSIC_URL = "./audio.mp3";
let bgMusic = new Audio(MUSIC_URL);
bgMusic.loop = true;
bgMusic.volume = 1.0;

const loader = new THREE.TextureLoader();
const photoFiles = ['./image1.jpeg', './image2.jpeg', './image3.jpeg', './image4.jpeg', './image5.jpeg'];
const photoTextures = [];
photoFiles.forEach((f, i) => photoTextures[i] = loader.load(f));

// User selected images
let userSelectedImages = [];
let imageShuffleOrder = [0, 1, 2, 3, 4];

function createCustomTexture(type) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const cx = 128, cy = 128;

    if (type === 'gold_glow') {
        const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, 80);
        grd.addColorStop(0, '#FFFFFF');
        grd.addColorStop(0.15, '#FFFFE0');
        grd.addColorStop(0.3, '#FFD700');
        grd.addColorStop(0.6, '#FFA500');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, 256, 256);

    } else if (type === 'red_light') {
        const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, 100);
        grd.addColorStop(0, '#FFAAAA');
        grd.addColorStop(0.25, '#FF4444');
        grd.addColorStop(0.5, '#FF0000');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, 256, 256);

    } else if (type === 'gift_red') {
        ctx.fillStyle = '#D32F2F';
        ctx.fillRect(30, 30, 196, 196);
        ctx.fillStyle = '#FFD700';
        ctx.fillRect(98, 30, 60, 196);
        ctx.fillRect(30, 98, 196, 60);
        ctx.strokeStyle = "rgba(255, 215, 0, 0.6)";
        ctx.lineWidth = 3;
        ctx.strokeRect(30, 30, 196, 196);
    } else if (type === 'green_glow') {
        const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, 80);
        grd.addColorStop(0, '#FFFFFF');
        grd.addColorStop(0.15, '#AAFFAA');
        grd.addColorStop(0.3, '#00FF00');
        grd.addColorStop(0.6, '#00AA00');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, 256, 256);
    }
    return new THREE.CanvasTexture(canvas);
}

const textures = {
    gold: createCustomTexture('gold_glow'),
    red: createCustomTexture('red_light'),
    gift: createCustomTexture('gift_red'),
    green: createCustomTexture('green_glow')
};

// ==========================================
// 2. SYSTEM CONFIG
// ==========================================
function getDeviceConfig() {
    const isMobile = window.innerWidth < 768;
    const isSmallMobile = window.innerWidth < 480;
    
    if (isSmallMobile) {
        return {
            goldCount: 800,
            redCount: 120,
            greenCount: 160,
            giftCount: 60,
            explodeRadius: 65,
            photoOrbitRadius: 25,
            treeHeight: 70,
            treeBaseRadius: 35,
            sparkleCount: 60,
            ledCount: 18
        };
    } else if (isMobile) {
        return {
            goldCount: 1200,
            redCount: 180,
            greenCount: 240,
            giftCount: 90,
            explodeRadius: 65,
            photoOrbitRadius: 25,
            treeHeight: 70,
            treeBaseRadius: 35,
            sparkleCount: 90,
            ledCount: 22
        };
    } else {
        return {
            goldCount: 2000,
            redCount: 300,
            greenCount: 400,
            giftCount: 150,
            explodeRadius: 65,
            photoOrbitRadius: 25,
            treeHeight: 70,
            treeBaseRadius: 35,
            sparkleCount: 140,
            ledCount: 28
        };
    }
}

let CONFIG = getDeviceConfig();

let scene, camera, renderer;
let groupGold, groupRed, groupGreen, groupGift;
let photoMeshes = [];
let titleMesh, starMesh, loveMesh;
let sparkleMeshes = [];
let giftBoxes = [];
let ledStrings = [];

let state = 'TREE';
let previousState = 'TREE';
let selectedIndex = 0;
let handX = 0.5;

// ==========================================
// 3. THREE.JS SYSTEM
// ==========================================
function init3D() {
    const container = document.getElementById('canvas-container');
    
    // Update config based on device
    CONFIG = getDeviceConfig();
    
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x000000, 0.0015);

    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.z = 100;

    updateCameraForDevice();
    window.addEventListener('resize', updateCameraForDevice);

    // Optimize renderer for device
    const isMobile = window.innerWidth < 768;
    const isSmallMobile = window.innerWidth < 480;

    renderer = new THREE.WebGLRenderer({
        antialias: !isSmallMobile, // Disable antialiasing on small devices for performance
        alpha: false,
        powerPreference: "high-performance",
        stencil: false,
        depth: true,
        precision: isSmallMobile ? "lowp" : "highp" // Lower precision on small mobile
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    // Limit pixel ratio for better performance on mobile
    const maxPixelRatio = isSmallMobile ? 1.0 : (isMobile ? 1.5 : 3);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio));
    renderer.shadowMap.enabled = false;
    renderer.sortObjects = !isMobile; // Disable sorting on mobile for performance
    container.appendChild(renderer.domElement);

    groupGold = createParticleSystem('gold', CONFIG.goldCount, 2.2);
    groupRed = createParticleSystem('red', CONFIG.redCount, 3.8);
    groupGreen = createParticleSystem('green', CONFIG.greenCount, 2.5);
    groupGift = createParticleSystem('gift', CONFIG.giftCount, 3.2);

    createPhotos();
    createDecorations();
    createSparkles();
    animate();
}

function createParticleSystem(type, count, size) {
    const pPositions = [];
    const pExplodeTargets = [];
    const pTreeTargets = [];
    const pHeartTargets = [];
    const sizes = [];
    const phases = [];

    for (let i = 0; i < count; i++) {
        // --- TREE ---
        const h = Math.random() * CONFIG.treeHeight;
        const y = h - CONFIG.treeHeight / 2;
        let radiusRatio;
        if (type === 'gold') {
            radiusRatio = Math.sqrt(Math.random());
        } else if (type === 'green') {
            radiusRatio = 0.85 + Math.random() * 0.15; // Xanh lục phân bố đều hơn
        } else {
            radiusRatio = 0.9 + Math.random() * 0.1;
        }
        const maxR = (1 - (h / CONFIG.treeHeight)) * CONFIG.treeBaseRadius;
        const r = maxR * radiusRatio;
        const theta = Math.random() * Math.PI * 2;
        pTreeTargets.push(r * Math.cos(theta), y, r * Math.sin(theta));

        // --- EXPLODE ---
        const u = Math.random();
        const v = Math.random();
        const phi = Math.acos(2 * v - 1);
        const lam = 2 * Math.PI * u;
        let radMult = (type === 'gift') ? 1.2 : 1.0;
        const rad = CONFIG.explodeRadius * Math.cbrt(Math.random()) * radMult;
        pExplodeTargets.push(
            rad * Math.sin(phi) * Math.cos(lam),
            rad * Math.sin(phi) * Math.sin(lam),
            rad * Math.cos(phi)
        );

        // --- SOFT HEART ---
        const tHeart = Math.random() * Math.PI * 2;
        let hx = 16 * Math.pow(Math.sin(tHeart), 3);
        let hy = 13 * Math.cos(tHeart) - 5 * Math.cos(2 * tHeart) - 2 * Math.cos(3 * tHeart) - Math.cos(4 * tHeart);

        const rFill = Math.pow(Math.random(), 0.3);
        hx *= rFill;
        hy *= rFill;
        let hz = (Math.random() - 0.5) * 8 * rFill;

        const noise = 1.0;
        hx += (Math.random() - 0.5) * noise;
        hy += (Math.random() - 0.5) * noise;
        hz += (Math.random() - 0.5) * noise;

        const scaleH = 2.2;
        pHeartTargets.push(hx * scaleH, hy * scaleH + 5, hz);

        // --- INIT ---
        pPositions.push(pTreeTargets[i * 3], pTreeTargets[i * 3 + 1], pTreeTargets[i * 3 + 2]);
        sizes.push(size);
        phases.push(Math.random() * Math.PI * 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pPositions, 3));
    geo.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));

    // Init colors - Giữ màu vàng, đỏ và xanh lục cho cây thông
    const colors = new Float32Array(count * 3);
    const baseColor = new THREE.Color();
    if (type === 'gold') {
        baseColor.setHex(0xFFD700); // Vàng kim
    } else if (type === 'red') {
        baseColor.setHex(0xFF0000); // Đỏ
    } else if (type === 'green') {
        baseColor.setHex(0x00FF00); // Xanh lục
    } else {
        baseColor.setHex(0xFFFFFF); // Trắng cho quà
    }

    for (let i = 0; i < count; i++) {
        colors[i * 3] = baseColor.r;
        colors[i * 3 + 1] = baseColor.g;
        colors[i * 3 + 2] = baseColor.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    geo.userData = {
        tree: pTreeTargets,
        explode: pExplodeTargets,
        heart: pHeartTargets,
        phases: phases,
        baseColor: baseColor,
        baseSize: size
    };

    let textureMap;
    if (type === 'gold') textureMap = textures.gold;
    else if (type === 'red') textureMap = textures.red;
    else if (type === 'green') textureMap = textures.green;
    else textureMap = textures.gift;

    const mat = new THREE.PointsMaterial({
        size: size,
        map: textureMap,
        transparent: true,
        opacity: 1.0,
        vertexColors: true,
        blending: (type === 'gift') ? THREE.NormalBlending : THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true
    });

    const points = new THREE.Points(geo, mat);
    scene.add(points);
    return points;
}

function createPhotoFrameTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    // Background gradient
    const grd = ctx.createLinearGradient(0, 0, 512, 512);
    grd.addColorStop(0, '#FFB6C1');
    grd.addColorStop(0.3, '#FF69B4');
    grd.addColorStop(0.5, '#FFD700');
    grd.addColorStop(0.7, '#FF69B4');
    grd.addColorStop(1, '#FFB6C1');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 512, 512);

    // Inner shadow để tạo chiều sâu
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(20, 20, 472, 472);

    // Outer glow
    ctx.shadowColor = '#FFB6C1';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;

    // Border chính với gradient
    const borderGrd = ctx.createLinearGradient(0, 0, 512, 0);
    borderGrd.addColorStop(0, '#FFD700');
    borderGrd.addColorStop(0.25, '#FFB6C1');
    borderGrd.addColorStop(0.5, '#FF69B4');
    borderGrd.addColorStop(0.75, '#FFB6C1');
    borderGrd.addColorStop(1, '#FFD700');

    ctx.strokeStyle = borderGrd;
    ctx.lineWidth = 25;
    ctx.strokeRect(25, 25, 462, 462);

    // Inner border sáng hơn
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 8;
    ctx.strokeRect(35, 35, 442, 442);

    // Corner decorations - stars
    const drawStar = (x, y, size) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = '#FFD700';
        ctx.shadowColor = '#FFB6C1';
        ctx.shadowBlur = 15;
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
            const angle = (18 + i * 72) * Math.PI / 180;
            const px = Math.cos(angle) * size;
            const py = -Math.sin(angle) * size;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
            const innerAngle = (54 + i * 72) * Math.PI / 180;
            ctx.lineTo(Math.cos(innerAngle) * size * 0.4, -Math.sin(innerAngle) * size * 0.4);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    };

    // Vẽ sao ở 4 góc
    drawStar(50, 50, 20);
    drawStar(462, 50, 20);
    drawStar(50, 462, 20);
    drawStar(462, 462, 20);

    // Hoa tuyết trang trí màu trắng
    const drawSnowflake = (x, y, size) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.strokeStyle = '#FFFFFF';
        ctx.fillStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.shadowColor = '#FFFFFF';
        ctx.shadowBlur = 8;

        // Vẽ hoa tuyết 6 cánh
        for (let i = 0; i < 6; i++) {
            ctx.save();
            ctx.rotate((i * 60) * Math.PI / 180);

            // Cánh chính
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(0, -size);
            ctx.stroke();

            // Nhánh ngang
            ctx.beginPath();
            ctx.moveTo(-size * 0.3, -size * 0.5);
            ctx.lineTo(size * 0.3, -size * 0.5);
            ctx.stroke();

            // Nhánh chéo
            ctx.beginPath();
            ctx.moveTo(-size * 0.2, -size * 0.3);
            ctx.lineTo(size * 0.2, -size * 0.7);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(size * 0.2, -size * 0.3);
            ctx.lineTo(-size * 0.2, -size * 0.7);
            ctx.stroke();

            ctx.restore();
        }

        // Tâm hoa tuyết
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.15, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    };

    // Vẽ hoa tuyết xung quanh khung
    for (let i = 0; i < 8; i++) {
        const angle = (i * 45) * Math.PI / 180;
        const radius = 200;
        const x = 256 + Math.cos(angle) * radius;
        const y = 256 + Math.sin(angle) * radius;
        drawSnowflake(x, y, 12);
    }

    // Thêm một số hoa tuyết nhỏ hơn ở các vị trí khác
    for (let i = 0; i < 12; i++) {
        const angle = (i * 30) * Math.PI / 180;
        const radius = 180 + (i % 2) * 30;
        const x = 256 + Math.cos(angle) * radius;
        const y = 256 + Math.sin(angle) * radius;
        drawSnowflake(x, y, 8);
    }

    return new THREE.CanvasTexture(canvas);
}

function createPhotos() {
    const geo = new THREE.PlaneGeometry(8, 8);
    const borderGeo = new THREE.PlaneGeometry(9.5, 9.5);
    const frameTexture = createPhotoFrameTexture();
    frameTexture.needsUpdate = true;

    const borderMat = new THREE.MeshBasicMaterial({
        map: frameTexture,
        transparent: true,
        opacity: 1.0,
        side: THREE.DoubleSide
    });

    const glowGeo = new THREE.PlaneGeometry(10, 10);
    const glowMat = new THREE.MeshBasicMaterial({
        color: 0xFFB6C1,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide
    });

    // Use textures in order - shuffle will happen on explode
    for (let i = 0; i < 5; i++) {
        const textureIndex = i < photoTextures.length ? i : 0;
        const mat = new THREE.MeshBasicMaterial({
            map: photoTextures[textureIndex],
            side: THREE.DoubleSide
        });

        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 10;

        const border = new THREE.Mesh(borderGeo, borderMat);
        border.position.z = -0.1;
        mesh.add(border);

        const glow = new THREE.Mesh(glowGeo, glowMat);
        glow.position.z = -0.15;
        mesh.add(glow);

        mesh.visible = false;
        mesh.scale.set(0, 0, 0);
        mesh.userData.textureIndex = textureIndex; // Store original texture index

        scene.add(mesh);
        photoMeshes.push(mesh);
    }
}


function createSnowflakeTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');

    ctx.strokeStyle = '#FFFFFF';
    ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#FFFFFF';
    ctx.shadowBlur = 5;

    const centerX = 32;
    const centerY = 32;
    const size = 20;

    // Vẽ hoa tuyết 6 cánh
    for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.rotate((i * 60) * Math.PI / 180);

        // Cánh chính
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -size);
        ctx.stroke();

        // Nhánh ngang
        ctx.beginPath();
        ctx.moveTo(-size * 0.3, -size * 0.5);
        ctx.lineTo(size * 0.3, -size * 0.5);
        ctx.stroke();

        // Nhánh chéo
        ctx.beginPath();
        ctx.moveTo(-size * 0.2, -size * 0.3);
        ctx.lineTo(size * 0.2, -size * 0.7);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(size * 0.2, -size * 0.3);
        ctx.lineTo(-size * 0.2, -size * 0.7);
        ctx.stroke();

        ctx.restore();
    }

    // Tâm hoa tuyết
    ctx.beginPath();
    ctx.arc(centerX, centerY, size * 0.15, 0, Math.PI * 2);
    ctx.fill();

    return new THREE.CanvasTexture(canvas);
}

function createSparkles() {
    const sparkleGeo = new THREE.BufferGeometry();
    const sparkleCount = CONFIG.sparkleCount || 140;
    const positions = new Float32Array(sparkleCount * 3);
    const velocities = new Float32Array(sparkleCount);
    const minRadius = CONFIG.treeBaseRadius + 20; // Tránh vùng cây thông
    const maxRadius = 180;
    const minYClear = CONFIG.treeHeight / 2 + 12; // Không cắt ngang cây
    const maxY = CONFIG.treeHeight + 120; // điểm reset trên cao
    const minY = -CONFIG.treeHeight - 80; // đáy để reset

    for (let i = 0; i < sparkleCount; i++) {
        let x, y, z;
        // Lấy vị trí ngẫu nhiên nhưng tránh vùng trung tâm
        for (let attempt = 0; attempt < 5; attempt++) {
            const r = minRadius + Math.random() * (maxRadius - minRadius);
            const u = Math.random();
            const v = Math.random();
            const theta = 2 * Math.PI * u;
            const phi = Math.acos(2 * v - 1);
            x = r * Math.sin(phi) * Math.cos(theta);
            y = r * Math.cos(phi);
            z = r * Math.sin(phi) * Math.sin(theta);
            if (Math.abs(y) < minYClear) {
                y = Math.sign(y || 1) * (minYClear + Math.random() * 8);
            }
            if (Math.hypot(x, z) > minRadius) break;
        }
        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;
        velocities[i] = 0.15 + Math.random() * 0.25; // tốc độ rơi
    }

    sparkleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    // Lưu tốc độ rơi và giới hạn để animate
    sparkleGeo.userData = { velocities, minY, maxY };

    const snowflakeTexture = createSnowflakeTexture();
    snowflakeTexture.needsUpdate = true;

    const sparkleMat = new THREE.PointsMaterial({
        size: 8,
        map: snowflakeTexture,
        color: 0xFFFFFF,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true
    });

    const sparkles = new THREE.Points(sparkleGeo, sparkleMat);
    sparkles.renderOrder = 1;  
    scene.add(sparkles);
    sparkleMeshes.push(sparkles);
}

function createDecorations() {
    // MERRY CHRISTMAS - Màu vàng kim với shadow đỏ
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.font = 'bold italic 90px "Times New Roman"';
    ctx.fillStyle = '#FFD700';
    ctx.textAlign = 'center';
    ctx.shadowColor = "#FF0000";
    ctx.shadowBlur = 50;
    ctx.shadowOffsetX = 3;
    ctx.shadowOffsetY = 3;
    ctx.fillText("MERRY CHRISTMAS", 512, 130);

    // Gradient overlay vàng
    const grd = ctx.createLinearGradient(0, 0, 1024, 0);
    grd.addColorStop(0, '#FFD700');
    grd.addColorStop(0.5, '#FFA500');
    grd.addColorStop(1, '#FFD700');
    ctx.fillStyle = grd;
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillRect(0, 0, 1024, 256);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        blending: THREE.AdditiveBlending
    });
    titleMesh = new THREE.Mesh(new THREE.PlaneGeometry(60, 15), mat);
    titleMesh.position.set(0, 50, 0);
    scene.add(titleMesh);

    // STAR - Màu vàng
    const starCanvas = document.createElement('canvas');
    starCanvas.width = 256;
    starCanvas.height = 256;
    const sCtx = starCanvas.getContext('2d');
    sCtx.fillStyle = "#FFD700";
    sCtx.shadowColor = "#FFA500";
    sCtx.shadowBlur = 30;
    sCtx.beginPath();
    const cx = 128, cy = 128, outer = 100, inner = 40;
    for (let i = 0; i < 5; i++) {
        sCtx.lineTo(
            cx + Math.cos((18 + i * 72) / 180 * Math.PI) * outer,
            cy - Math.sin((18 + i * 72) / 180 * Math.PI) * outer
        );
        sCtx.lineTo(
            cx + Math.cos((54 + i * 72) / 180 * Math.PI) * inner,
            cy - Math.sin((54 + i * 72) / 180 * Math.PI) * inner
        );
    }
    sCtx.closePath();
    sCtx.fill();

    const starTex = new THREE.CanvasTexture(starCanvas);
    starTex.needsUpdate = true;
    const starMat = new THREE.MeshBasicMaterial({
        map: starTex,
        transparent: true,
        blending: THREE.AdditiveBlending
    });
    starMesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), starMat);
    starMesh.position.set(0, CONFIG.treeHeight / 2 + 5, 0);

    scene.add(starMesh);

    const loveCanvas = document.createElement('canvas');
    loveCanvas.width = 1024;
    loveCanvas.height = 256;
    const loveTex = new THREE.CanvasTexture(loveCanvas);
    loveTex.needsUpdate = true;
    const loveMat = new THREE.MeshBasicMaterial({
        map: loveTex,
        transparent: true,
        blending: THREE.AdditiveBlending
    });
    loveMesh = new THREE.Mesh(new THREE.PlaneGeometry(70, 18), loveMat);
    loveMesh.position.set(0, 0, 20);
    loveMesh.visible = false;
    scene.add(loveMesh);

    // Tạo hộp quà ở 2 bên dưới
    createGiftBoxes();

    // Tạo dây đèn LED ở 2 bên trên
    createLEDStrings();

}

function createGiftBoxTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    // Nền đỏ
    ctx.fillStyle = '#D32F2F';
    ctx.fillRect(0, 0, 128, 128);

    // Dây vàng
    ctx.fillStyle = '#FFD700';
    ctx.fillRect(54, 0, 20, 128); // Dọc
    ctx.fillRect(0, 54, 128, 20); // Ngang

    // Border vàng
    ctx.strokeStyle = '#FFD700';
    ctx.lineWidth = 3;
    ctx.strokeRect(5, 5, 118, 118);

    // Highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.fillRect(5, 5, 118, 30);

    return new THREE.CanvasTexture(canvas);
}

function createGiftBoxes() {
    const giftTexture = createGiftBoxTexture();
    giftTexture.needsUpdate = true;

    const boxGeo = new THREE.BoxGeometry(8, 8, 8);
    const mat = new THREE.MeshBasicMaterial({ map: giftTexture });

    const baseY = -CONFIG.treeHeight / 2 - 10;
    const z = 20;

    // Giảm số lượng gift boxes trên mobile
    const isMobile = window.innerWidth < 768;
    const isSmallMobile = window.innerWidth < 480;
    
    let leftX, rightX;
    if (isSmallMobile) {
        // Chỉ 2 gift boxes trên mobile nhỏ
        leftX = [-80];
        rightX = [80];
    } else if (isMobile) {
        // 4 gift boxes trên mobile
        leftX = [-80, -56];
        rightX = [56, 80];
    } else {
        // 6 gift boxes trên desktop
        leftX = [-80, -68, -56];
        rightX = [56, 68, 80];
    }

    [...leftX, ...rightX].forEach(x => {
        const box = new THREE.Mesh(boxGeo, mat);
        box.position.set(x, baseY, z);
        box.rotation.y = (Math.random() - 0.5) * 0.3;

        scene.add(box);
        giftBoxes.push(box);
    });
}



function createLEDLightTexture(color) {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');

    const grd = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, '#FFFFFF');
    grd.addColorStop(0.3, color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');

    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 32, 32);

    return new THREE.CanvasTexture(canvas);
}

function createLEDStrings() {
    const colors = ['#FF3B3B', '#3BFF6A', '#FFD93B'];

    // ===== THÔNG SỐ CHUẨN =====
    const baseY = 45;        // độ cao chuẩn
    const sagDepth = 4;      // độ võng
    const ledCount = CONFIG.ledCount || 28;     // số bóng mỗi dây

    // Khoảng cách so với baseY
    const upperOffsetY = +6;   // 2 dây trên
    const lowerOffsetY = -6;   // 2 dây dưới

    // Chiều dài dây
    const longRange = 115;   // dây dài (trên)
    const shortRange = 85;    // dây ngắn (dưới)

    const configs = [
        // ===== 2 DÂY TRÊN (DÀI) =====
        { y: baseY + upperOffsetY, start: -longRange, end: -35, offset: 0 },
        { y: baseY + upperOffsetY, start: 35, end: longRange, offset: Math.PI },

        // ===== 2 DÂY DƯỚI (NGẮN) =====
        { y: baseY + lowerOffsetY, start: -shortRange, end: -30, offset: Math.PI / 2 },
        { y: baseY + lowerOffsetY, start: 30, end: shortRange, offset: Math.PI * 1.5 }
    ];

    configs.forEach(cfg => {
        const group = new THREE.Group();

        for (let i = 0; i < ledCount; i++) {
            const t = i / (ledCount - 1);
            const x = cfg.start + (cfg.end - cfg.start) * t;

            // 👌 võng parabol dựa trên baseY
            const y = cfg.y - sagDepth * (1 - Math.pow(2 * t - 1, 2));

            const tex = createLEDLightTexture(colors[i % colors.length]);
            tex.needsUpdate = true;

            const mat = new THREE.MeshBasicMaterial({
                map: tex,
                transparent: true,
                blending: THREE.AdditiveBlending,
                opacity: 0.9
            });

            const led = new THREE.Mesh(
                new THREE.PlaneGeometry(1.4, 1.4),
                mat
            );

            led.position.set(x, y, 0);
            led.userData.base = { x, y };

            group.add(led);
        }

        scene.add(group);
        ledStrings.push({
            group,
            timeOffset: cfg.offset
        });
    });
}




function updateParticleGroup(group, type, targetState, speed, handRotY, time) {
    const positions = group.geometry.attributes.position.array;
    const sizes = group.geometry.attributes.size.array;
    const colors = group.geometry.attributes.color.array;
    const phases = group.geometry.userData.phases;
    const baseColor = group.geometry.userData.baseColor;
    const baseSize = group.geometry.userData.baseSize;

    const targetKey = (targetState === 'TREE') ? 'tree' : (targetState === 'HEART' ? 'heart' : 'explode');
    const targets = group.geometry.userData[(targetState === 'PHOTO') ? 'explode' : targetKey];

    // 1. Update positions
    for (let i = 0; i < positions.length; i++) {
        positions[i] += (targets[i] - positions[i]) * speed;
    }
    group.geometry.attributes.position.needsUpdate = true;

    // 2. COLOR & SIZE
    const count = positions.length / 3;

    if (targetState === 'TREE') {
        group.rotation.y += 0.003;

        for (let i = 0; i < count; i++) {
            sizes[i] = baseSize;
            let brightness = 1.0;
            if (type === 'red') {
                // Đỏ nhấp nháy
                brightness = 0.5 + 0.5 * Math.sin(time * 3 + phases[i]);
            } else if (type === 'gold') {
                // Vàng nhấp nháy
                brightness = 0.8 + 0.4 * Math.sin(time * 10 + phases[i]);
            } else if (type === 'green') {
                // Xanh lục nhấp nháy
                brightness = 0.6 + 0.5 * Math.sin(time * 4 + phases[i]);
            }
            colors[i * 3] = baseColor.r * brightness;
            colors[i * 3 + 1] = baseColor.g * brightness;
            colors[i * 3 + 2] = baseColor.b * brightness;
        }
        group.geometry.attributes.color.needsUpdate = true;
        group.geometry.attributes.size.needsUpdate = true;

    } else if (targetState === 'HEART') {
        group.rotation.y = 0;
        const beatScale = 1 + Math.abs(Math.sin(time * 3)) * 0.15;
        group.scale.set(beatScale, beatScale, beatScale);

        for (let i = 0; i < count; i++) {
            colors[i * 3] = baseColor.r;
            colors[i * 3 + 1] = baseColor.g;
            colors[i * 3 + 2] = baseColor.b;
            if (i % 3 === 0) sizes[i] = baseSize;
            else sizes[i] = 0;
        }
        group.geometry.attributes.color.needsUpdate = true;
        group.geometry.attributes.size.needsUpdate = true;

    } else {
        // EXPLODE
        group.scale.set(1, 1, 1);
        group.rotation.y += (handRotY - group.rotation.y) * 0.1;

        for (let i = 0; i < count; i++) {
            sizes[i] = baseSize;
            let brightness = 1.0;
            if (type === 'gold' || type === 'red' || type === 'green') {
                brightness = 0.8 + 0.5 * Math.sin(time * 12 + phases[i]);
            }
            colors[i * 3] = baseColor.r * brightness;
            colors[i * 3 + 1] = baseColor.g * brightness;
            colors[i * 3 + 2] = baseColor.b * brightness;
        }
        group.geometry.attributes.size.needsUpdate = true;
        group.geometry.attributes.color.needsUpdate = true;
    }
}

// Frame skipping for mobile performance
let lastFrameTime = 0;
let frameSkip = 0;

function animate(currentTime) {
    requestAnimationFrame(animate);
    
    // Frame skipping on mobile for better performance
    const isMobileDevice = window.innerWidth < 768;
    if (isMobileDevice) {
        const targetFPS = 30;
        const frameInterval = 1000 / targetFPS;
        if (currentTime - lastFrameTime < frameInterval) {
            return;
        }
        lastFrameTime = currentTime;
    }
    
    const time = Date.now() * 0.001;
    const speed = 0.08;
    const handRotY = (handX - 0.5) * 4.0;

    updateParticleGroup(groupGold, 'gold', state, speed, handRotY, time);
    updateParticleGroup(groupRed, 'red', state, speed, handRotY, time);
    updateParticleGroup(groupGreen, 'green', state, speed, handRotY, time);
    updateParticleGroup(groupGift, 'gift', state, speed, handRotY, time);

    // Update sparkles
    sparkleMeshes.forEach(sparkle => {
        const positions = sparkle.geometry.attributes.position.array;
        const vel = sparkle.geometry.userData?.velocities;
        const minY = sparkle.geometry.userData?.minY ?? -CONFIG.treeHeight - 80;
        const maxY = sparkle.geometry.userData?.maxY ?? CONFIG.treeHeight + 120;
        const count = positions.length / 3;
        for (let i = 0; i < count; i++) {
            const idx = i * 3 + 1;
            const v = vel ? vel[i] : 0.2;
            positions[idx] -= v;
            if (positions[idx] < minY) {
                positions[idx] = maxY;
            }
        }
        sparkle.geometry.attributes.position.needsUpdate = true;
    });

    // Update hộp quà - xoay nhẹ và nhấp nháy (giảm tần suất trên mobile)
    if (!isMobileDevice || frameSkip % 2 === 0) {
        giftBoxes.forEach((box, i) => {
            if (box.userData.rotationSpeed) {
                box.rotation.y += box.userData.rotationSpeed;
            } else {
                box.rotation.y += 0.002;
            }
            box.rotation.x = Math.sin(time * 0.5 + i) * 0.05;
            const baseY = box.userData.baseY || -CONFIG.treeHeight / 2 - 8;
            if (!box.userData.baseY) box.userData.baseY = baseY;
            const bobOffset = box.userData.bobOffset || 0;
            const bobSpeed = box.userData.bobSpeed || 0.3;
            box.position.y = baseY + Math.sin(time * bobSpeed + bobOffset) * 0.5;
        });
    }

    // Update đèn LED - nhấp nháy (giảm tần suất update trên mobile)
    if (!isMobileDevice || frameSkip % 2 === 0) {
        ledStrings.forEach((ledString, sIdx) => {
            ledString.group.children.forEach((led, i) => {
                const waveSpeed = 0.8;
                const waveHeight = 0.8;

                const base = led.userData.base;

                // 🌊 gợn sóng rất nhẹ
                led.position.y =
                    base.y +
                    Math.sin(time * waveSpeed + i * 0.5 + ledString.timeOffset) * waveHeight;

                // ✨ NHẤP NHÁY MỀM (slow breathing)
                const glow =
                    0.8 +
                    0.2 *
                    Math.sin(
                        time * 1.2 +          // 👈 chậm hơn
                        i * 0.4 +              // 👈 lệch pha từng bóng
                        sIdx * 1.5             // 👈 lệch giữa các dây
                    );

                led.material.opacity = glow;

                // ❌ bỏ scale → không giật
                led.lookAt(camera.position);
            });
        });
    }
    frameSkip++;



    photoMeshes.forEach((mesh, i) => {
        if (!mesh.material.map && photoTextures[i]) {
            mesh.material.map = photoTextures[i];
            mesh.material.needsUpdate = true;
        }
    });

    if (state === 'TREE') {
        titleMesh.visible = true;
        starMesh.visible = true;
        loveMesh.visible = false;
        titleMesh.scale.lerp(new THREE.Vector3(1, 1, 1), 0.1);
        starMesh.rotation.z -= 0.02;
        starMesh.material.opacity = 0.7 + 0.3 * Math.sin(time * 5);
        photoMeshes.forEach(m => {
            m.scale.lerp(new THREE.Vector3(0, 0, 0), 0.1);
            m.visible = false;
        });

        // Hiện hộp quà và dây đèn LED
        giftBoxes.forEach(box => box.visible = true);
        ledStrings.forEach(ledString => ledString.group.visible = true);

    } else if (state === 'HEART') {
        titleMesh.visible = false;
        starMesh.visible = false;
        loveMesh.visible = true;
        photoMeshes.forEach(m => { m.visible = false; });
        const s = 1 + Math.abs(Math.sin(time * 3)) * 0.1;
        loveMesh.scale.set(s, s, 1);

        // Hiện hộp quà và dây đèn LED
        giftBoxes.forEach(box => box.visible = true);
        ledStrings.forEach(ledString => ledString.group.visible = true);

    } else if (state === 'EXPLODE') {
        titleMesh.visible = false;
        starMesh.visible = false;
        loveMesh.visible = false;

        // Ẩn hộp quà và dây đèn LED
        giftBoxes.forEach(box => box.visible = false);
        ledStrings.forEach(ledString => ledString.group.visible = false);

        // Shuffle image order when entering EXPLODE state from a different state
        if (previousState !== 'EXPLODE') {
            // Shuffle the texture indices array
            imageShuffleOrder = [...Array(photoTextures.length).keys()];
            for (let i = imageShuffleOrder.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [imageShuffleOrder[i], imageShuffleOrder[j]] = [imageShuffleOrder[j], imageShuffleOrder[i]];
            }
            
            // Update photo meshes with shuffled textures - each position gets a different image
            photoMeshes.forEach((mesh, i) => {
                const shuffledIndex = imageShuffleOrder[i];
                if (shuffledIndex < photoTextures.length && photoTextures[shuffledIndex]) {
                    mesh.material.map = photoTextures[shuffledIndex];
                    mesh.material.needsUpdate = true;
                    mesh.userData.textureIndex = shuffledIndex;
                }
            });
        }

        const baseAngle = groupGold.rotation.y;
        const angleStep = (Math.PI * 2) / 5;
        let bestIdx = 0;
        let maxZ = -999;
        photoMeshes.forEach((mesh, i) => {
            mesh.visible = true;
            const angle = baseAngle + i * angleStep;
            const x = Math.sin(angle) * CONFIG.photoOrbitRadius;
            const z = Math.cos(angle) * CONFIG.photoOrbitRadius;
            const y = Math.sin(time + i) * 3;
            mesh.position.lerp(new THREE.Vector3(x, y, z), 0.1);
            mesh.lookAt(camera.position);
            if (z > maxZ) {
                maxZ = z;
                bestIdx = i;
            }
            if (z > 5) {
                const ds = 1.0 + (z / CONFIG.photoOrbitRadius) * 0.8;
                mesh.scale.lerp(new THREE.Vector3(ds, ds, ds), 0.1);
            } else {
                mesh.scale.lerp(new THREE.Vector3(0.6, 0.6, 0.6), 0.1);
            }
        });
        selectedIndex = bestIdx;

    } else if (state === 'PHOTO') {
        loveMesh.visible = false;

        // Ẩn hộp quà và dây đèn LED
        giftBoxes.forEach(box => box.visible = false);
        ledStrings.forEach(ledString => ledString.group.visible = false);

        photoMeshes.forEach((mesh, i) => {
            if (i === selectedIndex) {
                mesh.position.lerp(new THREE.Vector3(0, 0, 60), 0.1);
                mesh.scale.lerp(new THREE.Vector3(5, 5, 5), 0.1);
                mesh.lookAt(camera.position);
                mesh.rotation.z = 0;
            } else {
                mesh.scale.lerp(new THREE.Vector3(0, 0, 0), 0.1);
            }
        });
    }
    
    // Update previousState at the end of each frame
    previousState = state;
    
    renderer.render(scene, camera);
}

function startSystem() {
    const btnStart = document.getElementById('btnStart');
    const btnSelectImages = document.getElementById('btnSelectImages');
    const buttonGroup = document.querySelector('.button-group');
    const credit = document.getElementById('credit');
    
    if (btnStart) btnStart.style.display = 'none';
    if (btnSelectImages) btnSelectImages.style.display = 'none';
    if (buttonGroup) buttonGroup.style.display = 'none';
    if (credit) credit.style.display = 'none';
    
    const titleScreen = document.getElementById('title-screen');
    if (titleScreen) {
        titleScreen.style.display = 'none';
    }
    bgMusic.play().catch(e => console.log(e));
    init3D();

    const video = document.getElementsByClassName('input_video')[0];
    const canvas = document.getElementById('camera-preview');
    const ctx = canvas.getContext('2d');

    const hands = new Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });
    hands.setOptions({
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.7,
        minTrackingConfidence: 0.7
    });

    hands.onResults(results => {
        if (ctx && canvas) {
            ctx.clearRect(0, 0, canvas.width || 100, canvas.height || 75);
            if (results.image) {
                ctx.drawImage(results.image, 0, 0, canvas.width || 100, canvas.height || 75);
            }
        }

        // --- Hand Logic ---
        if (results.multiHandLandmarks.length === 2) {
            const h1 = results.multiHandLandmarks[0];
            const h2 = results.multiHandLandmarks[1];
            const distIndex = Math.hypot(h1[8].x - h2[8].x, h1[8].y - h2[8].y);
            const distThumb = Math.hypot(h1[4].x - h2[4].x, h1[4].y - h2[4].y);
            if (distIndex < 0.12 && distThumb < 0.12) {
                state = 'HEART';
                return;
            }
        }

        if (results.multiHandLandmarks.length > 0) {
            const lm = results.multiHandLandmarks[0];
            handX = lm[9].x;
            const tips = [8, 12, 16, 20];
            const wrist = lm[0];
            let openDist = 0;
            tips.forEach(i => openDist += Math.hypot(lm[i].x - wrist.x, lm[i].y - wrist.y));
            const avgDist = openDist / 4;
            const pinchDist = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y);

            if (avgDist < 0.22) {
                state = 'TREE';
            } else if (pinchDist < 0.04) {
                state = 'PHOTO';
            } else {
                state = 'EXPLODE';
            }
        } else {
            state = 'TREE';
        }
    });

    const cameraUtils = new Camera(video, {
        onFrame: async () => {
            await hands.send({ image: video });
        },
        width: 320,
        height: 240
    });
    cameraUtils.start();
}

window.addEventListener('resize', () => {
    if (camera && renderer) {
        camera.aspect = window.innerWidth / window.innerHeight;
        updateCameraForDevice();
        renderer.setSize(window.innerWidth, window.innerHeight);
        
        // Update pixel ratio on resize
        const isMobile = window.innerWidth < 768;
        const isSmallMobile = window.innerWidth < 480;
        const maxPixelRatio = isSmallMobile ? 1.0 : (isMobile ? 1.5 : 3);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio));
    }
});

// Initialize image selection on page load
document.addEventListener('DOMContentLoaded', () => {
    initImageSelection();
});

function updateCameraForDevice() {
    if (!camera) return;

    const isMobile = window.innerWidth < 768;
    const isSmallMobile = window.innerWidth < 480;

    if (isSmallMobile) {
        camera.fov = 110;
        camera.position.z = 80;
    } else if (isMobile) {
        camera.fov = 100;
        camera.position.z = 85; 
    } else {
        camera.fov = 75;
        camera.position.z = 100;
    }

    camera.updateProjectionMatrix();
}

// ==========================================
// IMAGE SELECTION AND CONVERSION
// ==========================================
function convertImageToJPEG(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = function(e) {
            const img = new Image();
            img.onload = function() {
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0);
                
                canvas.toBlob((blob) => {
                    if (blob) {
                        const url = URL.createObjectURL(blob);
                        resolve(url);
                    } else {
                        reject(new Error('Failed to convert image'));
                    }
                }, 'image/jpeg', 0.92);
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function updateImageCounter() {
    const counter = document.getElementById('imageCounter');
    if (counter) {
        counter.textContent = userSelectedImages.length;
    }
}

function loadUserImages() {
    // Update photoTextures with user selected images
    for (let i = 0; i < userSelectedImages.length && i < 5; i++) {
        // Dispose old texture if it exists
        if (photoTextures[i]) {
            if (photoTextures[i].dispose) {
                photoTextures[i].dispose();
            }
            if (photoTextures[i].image && photoTextures[i].image.src) {
                // Only revoke if it's a blob URL (user-selected image)
                if (photoTextures[i].image.src.startsWith('blob:')) {
                    URL.revokeObjectURL(photoTextures[i].image.src);
                }
            }
        }
        // Load new texture
        photoTextures[i] = loader.load(userSelectedImages[i]);
    }
    
    // Update existing photo meshes if already created
    if (photoMeshes.length > 0) {
        photoMeshes.forEach((mesh, i) => {
            if (i < userSelectedImages.length && photoTextures[i]) {
                mesh.material.map = photoTextures[i];
                mesh.material.needsUpdate = true;
                mesh.userData.textureIndex = i;
            }
        });
        
        // Reset shuffle order when images are updated
        imageShuffleOrder = [...Array(photoTextures.length).keys()];
    }
}

function initImageSelection() {
    const btnSelect = document.getElementById('btnSelectImages');
    const imageInput = document.getElementById('imageInput');
    
    if (!btnSelect || !imageInput) return;
    
    btnSelect.addEventListener('click', () => {
        imageInput.click();
    });
    
    imageInput.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;
        
        // Clear previous selections if starting fresh
        if (userSelectedImages.length >= 5) {
            userSelectedImages.forEach(url => URL.revokeObjectURL(url));
            userSelectedImages = [];
        }
        
        // Process up to 5 images
        const filesToProcess = files.slice(0, 5 - userSelectedImages.length);
        
        try {
            const convertedImages = await Promise.all(
                filesToProcess.map(file => convertImageToJPEG(file))
            );
            
            userSelectedImages.push(...convertedImages);
            updateImageCounter();
            loadUserImages();
        } catch (error) {
            console.error('Error converting images:', error);
            alert('Có lỗi khi xử lý ảnh. Vui lòng thử lại.');
        }
        
        // Reset input to allow selecting the same file again
        imageInput.value = '';
    });
    
    updateImageCounter();
}