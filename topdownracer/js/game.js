import { WebGLRenderer } from './webgl.js';
import { TRACKS, TILE_SIZE } from './tracks.js';

// --- Паттерн Observer (Наблюдатель) для управления вводом ---
class InputManager {
    constructor() {
        this.keys = {};
        window.addEventListener('keydown', (e) => this.keys[e.code] = true);
        window.addEventListener('keyup', (e) => this.keys[e.code] = false);
    }
    isDown(code) {
        return !!this.keys[code];
    }
}

// --- Сущность машины ---
class Car {
    constructor(x, y, angle) {
        this.reset(x, y, angle);
    }

    reset(x, y, angle) {
        this.x = x;
        this.y = y;
        this.angle = angle;
        this.speed = 0;
    }

    update(input, dt, onAsphalt) {
        const accel = 1650;
        const maxSpeed = onAsphalt ? 1620 : 680; // На траве/земле машина едет медленнее
        const friction = onAsphalt ? 0.96 : 0.88;
        const turnSpeed = 4.2;

        if (input.isDown('KeyW') || input.isDown('ArrowUp')) {
            this.speed += accel * dt;
        } else if (input.isDown('KeyS') || input.isDown('ArrowDown')) {
            this.speed -= accel * dt;
        }

        // Ограничение скорости и трение
        this.speed *= friction;
        this.speed = Math.max(-maxSpeed / 2, Math.min(maxSpeed, this.speed));

        // Поворот работает только когда машина движется
        if (Math.abs(this.speed) > 10) {
            const dir = this.speed > 0 ? 1 : -1;
            if (input.isDown('KeyA') || input.isDown('ArrowLeft')) {
                this.angle -= turnSpeed * dt * dir;
            }
            if (input.isDown('KeyD') || input.isDown('ArrowRight')) {
                this.angle += turnSpeed * dt * dir;
            }
        }

        this.x += Math.cos(this.angle) * this.speed * dt;
        this.y += Math.sin(this.angle) * this.speed * dt;
    }
}

// --- Основной класс игры (Facade / State Manager) ---
class Game {
    constructor() {
        const canvas = document.getElementById('gameCanvas');
        this.renderer = new WebGLRenderer(canvas);
        this.input = new InputManager();
        
        // UI элементы
        this.uiTimer = document.getElementById('timer');
        this.uiCheckpoints = document.getElementById('checkpoints');
        this.uiStatus = document.getElementById('status');

        // Состояние гонки
        this.currentTrack = TRACKS.oval;
        this.car = new Car(this.currentTrack.start.x, this.currentTrack.start.y, this.currentTrack.start.angle);
        
        this.raceStarted = false;
        this.raceFinished = false;
        this.elapsedTime = 0;
        this.lastTime = 0;

        this._bindUI();
    }

    _bindUI() {
        document.getElementById('btn-oval').addEventListener('click', () => this.switchTrack('oval'));
        document.getElementById('btn-s').addEventListener('click', () => this.switchTrack('s_shape'));
    }

    switchTrack(trackKey) {
        this.currentTrack = TRACKS[trackKey];
        this.resetRace();
    }

    resetRace() {
        this.car.reset(this.currentTrack.start.x, this.currentTrack.start.y, this.currentTrack.start.angle);
        this.currentTrack.checkpoints.forEach(cp => cp.passed = false);
        this.raceStarted = false;
        this.raceFinished = false;
        this.elapsedTime = 0;
        this.uiTimer.textContent = '0.00';
        this.uiCheckpoints.textContent = `0 / ${this.currentTrack.checkpoints.length}`;
        this.uiStatus.textContent = 'Нажми W / ↑ для старта';
    }

    async init() {
        // Загружаем все 3 спрайта 64x64
        await Promise.all([
            this.renderer.loadTexture('ground', 'sprites/ground.png'),
            this.renderer.loadTexture('asphalt', 'sprites/asphalt.png'),
            this.renderer.loadTexture('car', 'sprites/car.png')
        ]);

        this.lastTime = performance.now();
        requestAnimationFrame((t) => this.loop(t));
    }

    _getTileAt(x, y) {
        const col = Math.floor(x / TILE_SIZE);
        const row = Math.floor(y / TILE_SIZE);
        const grid = this.currentTrack.grid;
        if (row < 0 || row >= grid.length || col < 0 || col >= grid[0].length) return 0;
        return { col, row, type: grid[row][col] };
    }

    update(dt) {
        const tile = this._getTileAt(this.car.x, this.car.y);
        const onAsphalt = tile.type === 1;

        this.car.update(this.input, dt, onAsphalt);

        // Старт таймера при первом движении
        if (!this.raceStarted && !this.raceFinished && Math.abs(this.car.speed) > 15) {
            this.raceStarted = true;
            this.uiStatus.textContent = 'Гонка идет!';
        }

        if (this.raceStarted && !this.raceFinished) {
            this.elapsedTime += dt;
            this.uiTimer.textContent = this.elapsedTime.toFixed(2);

            // Проверка чекпоинтов
            let passedCount = 0;
            for (const cp of this.currentTrack.checkpoints) {
                if (!cp.passed && cp.col === tile.col && cp.row === tile.row) {
                    cp.passed = true;
                }
                if (cp.passed) passedCount++;
            }
            this.uiCheckpoints.textContent = `${passedCount} / ${this.currentTrack.checkpoints.length}`;

            // Проверка финиша (все чекпоинты пройдены и мы на зоне старта)
            const start = this.currentTrack.startZone;
            if (passedCount === this.currentTrack.checkpoints.length &&
                tile.col === start.col && tile.row === start.row) {
                this.raceFinished = true;
                this.uiStatus.textContent = `Финиш! Время: ${this.elapsedTime.toFixed(2)}с`;
            }
        }
    }

    render() {
        this.renderer.clear();

        // 1. Отрисовка карты (тайлы 64x64)
        const grid = this.currentTrack.grid;
        for (let row = 0; row < grid.length; row++) {
            for (let col = 0; col < grid[row].length; col++) {
                const tex = grid[row][col] === 1 ? 'asphalt' : 'ground';
                // Центр спрайта = col * TILE_SIZE + 32
                const x = col * TILE_SIZE + TILE_SIZE / 2;
                const y = row * TILE_SIZE + TILE_SIZE / 2;
                this.renderer.drawSprite(tex, x, y, TILE_SIZE, TILE_SIZE, 0);
            }
        }

        // 2. Отрисовка машины (поворот с учетом того, что спрайт направлен вправо)
        this.renderer.drawSprite('car', this.car.x, this.car.y, TILE_SIZE, TILE_SIZE, this.car.angle);
    }

    loop(currentTime) {
        const dt = (currentTime - this.lastTime) / 1000;
        this.lastTime = currentTime;

        this.update(Math.min(dt, 0.1)); // Защита от скачков времени при сворачивании вкладки
        this.render();

        requestAnimationFrame((t) => this.loop(t));
    }
}

// Запуск игры
const game = new Game();
game.init();
