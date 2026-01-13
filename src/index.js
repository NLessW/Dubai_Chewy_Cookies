const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const modeBtn = document.getElementById('modeBtn');

// 반응형 캔버스 크기 설정
function resizeCanvas() {
    canvas.width = Math.min(window.innerWidth * 0.95, 800);
    canvas.height = window.innerHeight * 0.75;
}
resizeCanvas();

let pieces = [];
let particles = [];

// 인터랙션 상태
let interactionMode = 'touch'; // 'touch' or 'cut'
let cutStart = null;
let cutEnd = null;
let isCutting = false;

let draggedPiece = null;
let dragOffset = { x: 0, y: 0 };

// --- 모드 토글 함수 ---
window.toggleMode = function () {
    if (interactionMode === 'touch') {
        interactionMode = 'cut';
        modeBtn.innerHTML = '🔪 자르기';
        modeBtn.classList.add('cut-mode');
    } else {
        interactionMode = 'touch';
        modeBtn.innerHTML = '🖐️ 만지기';
        modeBtn.classList.remove('cut-mode');
    }
};

// --- 물리 객체 클래스 (기존 로직 유지) ---
class Piece {
    constructor(vertices, x, y, fillingRatio = 1.0, isCut = false, leakSegments = []) {
        this.vertices = vertices;
        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.scale = 1;
        this.targetScale = 1;
        this.velScale = 0;
        this.noiseSeed = Math.random();

        this.fillingLife = 100 * fillingRatio;
        this.isCut = isCut;
        this.leakSegments = leakSegments;
    }

    update() {
        if (draggedPiece !== this) {
            this.x += this.vx;
            this.y += this.vy;
            this.vx *= 0.9;
            this.vy *= 0.9;
        }
        const k = 0.02;
        const damp = 0.6;
        const force = (this.targetScale - this.scale) * k;
        this.velScale += force;
        this.velScale *= damp;
        this.scale += this.velScale;
    }

    draw(ctx) {
        ctx.save();
        ctx.translate(this.x, this.y);
        const scaleY = (1 / Math.max(0.1, this.scale)) * 1.0;
        ctx.scale(this.scale, scaleY);

        ctx.beginPath();
        if (this.vertices.length > 0) {
            ctx.moveTo(this.vertices[0].x, this.vertices[0].y);
            for (let i = 1; i < this.vertices.length; i++) {
                ctx.lineTo(this.vertices[i].x, this.vertices[i].y);
            }
        }
        ctx.closePath();

        let maxR = 0;
        for (let v of this.vertices) maxR = Math.max(maxR, Math.hypot(v.x, v.y));

        const isDried = this.isCut && this.fillingLife <= 0;
        const grad = ctx.createRadialGradient(0, 0, maxR * 0.2, 0, 0, maxR);
        if (!isDried) {
            grad.addColorStop(0, '#8D6E63');
            grad.addColorStop(0.7, '#5D4037');
            grad.addColorStop(1, '#3E2723');
        } else {
            grad.addColorStop(0, '#A1887F');
            grad.addColorStop(0.7, '#795548');
            grad.addColorStop(1, '#5D4037');
        }
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        const pointCount = Math.floor(maxR * 0.6);
        for (let i = 0; i < pointCount; i++) {
            const rng = Math.sin(i * 12.34 + this.noiseSeed * 56.78) * 43758.5453;
            const randVal = rng - Math.floor(rng);
            const angle = randVal * Math.PI * 2;
            const r = (Math.cos(i) * 0.5 + 0.5) * maxR * 0.95;
            ctx.beginPath();
            ctx.arc(Math.cos(angle) * r, Math.sin(angle) * r, 1.5, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    squeezeFilling(amount, spread) {
        if (!this.isCut) return;
        if (this.fillingLife <= 0) return;
        if (this.leakSegments.length === 0) return;

        this.fillingLife -= amount;
        if (this.fillingLife < 0) this.fillingLife = 0;

        const count = Math.ceil(amount * 3);
        for (let i = 0; i < count; i++) {
            const segIndex = Math.floor(Math.random() * this.leakSegments.length);
            const seg = this.leakSegments[segIndex];
            const t = Math.random();
            const localX = seg.x1 + t * (seg.x2 - seg.x1);
            const localY = seg.y1 + t * (seg.y2 - seg.y1);
            const scaleY = (1 / Math.max(0.1, this.scale)) * 1.0;
            const globalX = this.x + localX * this.scale + (Math.random() - 0.5) * spread;
            const globalY = this.y + localY * scaleY + (Math.random() - 0.5) * spread;

            particles.push({
                x: globalX,
                y: globalY,
                vx: (Math.random() - 0.5) * 2,
                vy: Math.random() * 2 + 1,
                size: 2 + Math.random() * 4,
                color: Math.random() > 0.4 ? '#9CCC65' : '#FFD54F',
                type: Math.random() > 0.6 ? 'circle' : 'line',
                angle: Math.random() * Math.PI,
            });
        }
    }

    isPointInside(px, py) {
        const x = px - this.x;
        const y = py - this.y;
        let inside = false;
        for (let i = 0, j = this.vertices.length - 1; i < this.vertices.length; j = i++) {
            const xi = this.vertices[i].x,
                yi = this.vertices[i].y;
            const xj = this.vertices[j].x,
                yj = this.vertices[j].y;
            const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
            if (intersect) inside = !inside;
        }
        return inside;
    }
}

function initMochi() {
    pieces = [];
    particles = [];
    // 모바일 화면 크기에 맞춰 초기 크기 조정
    const r = Math.min(canvas.width, canvas.height) * 0.15;
    const steps = 60;
    const vertices = [];
    for (let i = 0; i < steps; i++) {
        const angle = (Math.PI * 2 * i) / steps;
        vertices.push({
            x: Math.cos(angle) * r,
            y: Math.sin(angle) * r,
        });
    }
    pieces.push(new Piece(vertices, canvas.width / 2, canvas.height / 2 - 30, 1.0, false, []));
}

// --- 수학 함수 (교차 판정 등) ---
function getSegmentIntersection(A, B, C, D) {
    const bx = B.x - A.x;
    const by = B.y - A.y;
    const dx = D.x - C.x;
    const dy = D.y - C.y;
    const bDotDPerp = bx * dy - by * dx;
    if (bDotDPerp === 0) return null;
    const cx = C.x - A.x;
    const cy = C.y - A.y;
    const t = (cx * dy - cy * dx) / bDotDPerp;
    if (t < 0 || t > 1) return null;
    const u = (cx * by - cy * bx) / bDotDPerp;
    if (u < 0 || u > 1) return null;
    return { x: A.x + t * bx, y: A.y + t * by };
}

function splitPiece(piece, cutStart, cutEnd) {
    const pieceVertsGlobal = piece.vertices.map((v) => ({ x: v.x + piece.x, y: v.y + piece.y }));
    let intersectPoints = [];

    for (let i = 0; i < pieceVertsGlobal.length; i++) {
        const p1 = pieceVertsGlobal[i];
        const p2 = pieceVertsGlobal[(i + 1) % pieceVertsGlobal.length];
        const hit = getSegmentIntersection(cutStart, cutEnd, p1, p2);
        if (hit) intersectPoints.push(hit);
    }

    if (intersectPoints.length < 2) return null;

    const newCutSegmentGlobal = {
        p1: intersectPoints[0],
        p2: intersectPoints[intersectPoints.length - 1],
    };

    const lp1 = { x: cutStart.x - piece.x, y: cutStart.y - piece.y };
    const lp2 = { x: cutEnd.x - piece.x, y: cutEnd.y - piece.y };
    const a = lp2.y - lp1.y;
    const b = lp1.x - lp2.x;
    const c = -a * lp1.x - b * lp1.y;

    const poly1 = [];
    const poly2 = [];
    const vertices = piece.vertices;

    for (let i = 0; i < vertices.length; i++) {
        const p = vertices[i];
        const nextP = vertices[(i + 1) % vertices.length];
        const dist = a * p.x + b * p.y + c;
        const nextDist = a * nextP.x + b * nextP.y + c;
        if (dist >= 0) poly1.push(p);
        else poly2.push(p);
        if ((dist >= 0 && nextDist < 0) || (dist < 0 && nextDist >= 0)) {
            const det = a * (nextP.x - p.x) + b * (nextP.y - p.y);
            if (det === 0) continue;
            const t = -dist / det;
            const intersect = {
                x: p.x + t * (nextP.x - p.x),
                y: p.y + t * (nextP.y - p.y),
            };
            poly1.push(intersect);
            poly2.push(intersect);
        }
    }

    if (poly1.length < 3 || poly2.length < 3) return null;

    function getCentroid(vs) {
        let sx = 0,
            sy = 0;
        vs.forEach((v) => {
            sx += v.x;
            sy += v.y;
        });
        return { x: sx / vs.length, y: sy / vs.length };
    }

    const c1 = getCentroid(poly1);
    const c2 = getCentroid(poly2);
    const newV1 = poly1.map((v) => ({ x: v.x - c1.x, y: v.y - c1.y }));
    const newV2 = poly2.map((v) => ({ x: v.x - c2.x, y: v.y - c2.y }));
    const g1 = { x: piece.x + c1.x, y: piece.y + c1.y };
    const g2 = { x: piece.x + c2.x, y: piece.y + c2.y };

    function getNewLeakSegments(centroidGlobal) {
        const segments = [];
        segments.push({
            x1: newCutSegmentGlobal.p1.x - centroidGlobal.x,
            y1: newCutSegmentGlobal.p1.y - centroidGlobal.y,
            x2: newCutSegmentGlobal.p2.x - centroidGlobal.x,
            y2: newCutSegmentGlobal.p2.y - centroidGlobal.y,
        });
        piece.leakSegments.forEach((seg) => {
            const gx1 = seg.x1 + piece.x;
            const gy1 = seg.y1 + piece.y;
            const gx2 = seg.x2 + piece.x;
            const gy2 = seg.y2 + piece.y;
            segments.push({
                x1: gx1 - centroidGlobal.x,
                y1: gy1 - centroidGlobal.y,
                x2: gx2 - centroidGlobal.x,
                y2: gy2 - centroidGlobal.y,
            });
        });
        return segments;
    }

    const leakSeg1 = getNewLeakSegments(g1);
    const leakSeg2 = getNewLeakSegments(g2);
    const remaining = piece.fillingLife;

    const res1 = new Piece(newV1, g1.x, g1.y, (remaining * 0.5) / 100, true, leakSeg1);
    const res2 = new Piece(newV2, g2.x, g2.y, (remaining * 0.5) / 100, true, leakSeg2);

    if (remaining > 0) {
        res1.fillingLife -= 5;
        res2.fillingLife -= 5;
    }

    const len = Math.hypot(a, b);
    const nx = a / len;
    const ny = b / len;
    const pushPower = 2.0;
    res1.vx = nx * pushPower;
    res1.vy = ny * pushPower;
    res2.vx = -nx * pushPower;
    res2.vy = -ny * pushPower;

    return [res1, res2];
}

// --- 통합 입력 핸들러 (마우스 + 터치) ---
function handleStart(x, y) {
    if (interactionMode === 'touch') {
        // 만지기 모드: 조각 선택 및 쥐어짜기
        for (let i = pieces.length - 1; i >= 0; i--) {
            if (pieces[i].isPointInside(x, y)) {
                draggedPiece = pieces[i];
                dragOffset = { x: x - pieces[i].x, y: y - pieces[i].y };
                draggedPiece.velScale = -0.05;
                draggedPiece.squeezeFilling(3, 20);

                // 선택된 조각을 맨 위로
                pieces.splice(i, 1);
                pieces.push(draggedPiece);
                break;
            }
        }
    } else {
        // 자르기 모드: 선 긋기 시작
        isCutting = true;
        cutStart = { x, y };
        cutEnd = { x, y };
    }
}

function handleMove(x, y) {
    if (draggedPiece) {
        const prevX = draggedPiece.x;
        const prevY = draggedPiece.y;
        draggedPiece.x = x - dragOffset.x;
        draggedPiece.y = y - dragOffset.y;
        const speed = Math.hypot(draggedPiece.x - prevX, draggedPiece.y - prevY);

        if (speed > 1 && Math.random() > 0.8) {
            draggedPiece.squeezeFilling(0.5, 10);
        }
    } else if (isCutting) {
        cutEnd = { x, y };
    }
}

function handleEnd() {
    if (draggedPiece) {
        draggedPiece = null;
    } else if (isCutting) {
        isCutting = false;
        processCut();
    }
}

// --- 마우스 이벤트 리스너 ---
canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    handleStart(e.clientX - rect.left, e.clientY - rect.top);
});
canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    handleMove(e.clientX - rect.left, e.clientY - rect.top);
});
window.addEventListener('mouseup', handleEnd);

// --- 터치 이벤트 리스너 ---
canvas.addEventListener(
    'touchstart',
    (e) => {
        e.preventDefault(); // 스크롤 방지
        const rect = canvas.getBoundingClientRect();
        const touch = e.touches[0];
        handleStart(touch.clientX - rect.left, touch.clientY - rect.top);
    },
    { passive: false }
);

canvas.addEventListener(
    'touchmove',
    (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const touch = e.touches[0];
        handleMove(touch.clientX - rect.left, touch.clientY - rect.top);
    },
    { passive: false }
);

window.addEventListener('touchend', handleEnd);

// --- 메인 로직 ---
function processCut() {
    const newPieces = [];
    let cutHappened = false;

    for (let i = 0; i < pieces.length; i++) {
        const hadFilling = pieces[i].fillingLife > 0;
        const result = splitPiece(pieces[i], cutStart, cutEnd);
        if (result) {
            newPieces.push(...result);
            cutHappened = true;
            if (hadFilling) {
                const midX = (result[0].x + result[1].x) / 2;
                const midY = (result[0].y + result[1].y) / 2;
                spawnParticles(midX, midY, 30);
            }
        } else {
            newPieces.push(pieces[i]);
        }
    }
    if (cutHappened) pieces = newPieces;
}

function spawnParticles(x, y, count) {
    for (let i = 0; i < count; i++) {
        particles.push({
            x: x + (Math.random() - 0.5) * 20,
            y: y + (Math.random() - 0.5) * 20,
            vx: (Math.random() - 0.5) * 5,
            vy: Math.random() * -3,
            size: 2 + Math.random() * 4,
            color: Math.random() > 0.4 ? '#9CCC65' : '#FFD54F',
            type: Math.random() > 0.6 ? 'circle' : 'line',
            angle: Math.random() * Math.PI,
        });
    }
}

window.resetGame = function () {
    initMochi();
};

function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    pieces.forEach((p) => {
        p.update();
        p.draw(ctx);
    });

    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vy += 0.2;
        p.x += p.vx;
        p.y += p.vy;

        if (p.y > canvas.height - 10) {
            p.y = canvas.height - 10;
            p.vy *= -0.5;
            p.vx *= 0.8;
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;

        if (p.type === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, p.size, 0, Math.PI * 2);
            ctx.fill();
        } else {
            ctx.beginPath();
            ctx.lineWidth = 2;
            ctx.moveTo(-p.size, 0);
            ctx.lineTo(p.size, 0);
            ctx.stroke();
        }
        ctx.restore();

        if (p.x < -50 || p.x > canvas.width + 50) particles.splice(i, 1);
    }

    if (isCutting) {
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([5, 5]);
        ctx.moveTo(cutStart.x, cutStart.y);
        ctx.lineTo(cutEnd.x, cutEnd.y);
        ctx.strokeStyle = '#D84315';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cutEnd.x, cutEnd.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#D84315';
        ctx.fill();
        ctx.restore();
    }

    requestAnimationFrame(animate);
}

initMochi();
animate();

window.addEventListener('resize', () => {
    resizeCanvas();
    // 화면 회전이나 리사이즈 시 초기화 안 하고 유지 (UX 위해)
    // 다만 좌표가 어긋날 수 있으니 리셋 버튼을 누르도록 유도하는 것이 좋음
});
