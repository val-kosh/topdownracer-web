export class WebGLRenderer {
    constructor(canvas) {
        this.gl = canvas.getContext('webgl');
        if (!this.gl) {
            alert('WebGL не поддерживается вашим браузером!');
            return;
        }
        this.width = canvas.width;
        this.height = canvas.height;
        this.textures = {};
        
        this._initShaders();
        this._initBuffers();
        
        // Включаем прозрачность для спрайта машины
        this.gl.enable(this.gl.BLEND);
        this.gl.blendFunc(this.gl.SRC_ALPHA, this.gl.ONE_MINUS_SRC_ALPHA);
    }

    _initShaders() {
        const gl = this.gl;

        // Вершинный шейдер: преобразует координаты в пространство WebGL (-1..1) и вращает спрайт
        const vsSource = `
            attribute vec2 a_position;
            attribute vec2 a_texCoord;

            uniform vec2 u_resolution;
            uniform vec2 u_translation;
            uniform vec2 u_scale;
            uniform float u_rotation;

            varying vec2 v_texCoord;

            void main() {
                // Масштабирование
                vec2 scaled = a_position * u_scale;

                // Вращение
                float c = cos(u_rotation);
                float s = sin(u_rotation);
                vec2 rotated = vec2(
                    scaled.x * c - scaled.y * s,
                    scaled.x * s + scaled.y * c
                );

                // Перемещение
                vec2 position = rotated + u_translation;

                // Из пикселей в clip space (-1..1)
                vec2 zeroToOne = position / u_resolution;
                vec2 zeroToTwo = zeroToOne * 2.0;
                vec2 clipSpace = zeroToTwo - 1.0;

                gl_Position = vec4(clipSpace * vec2(1, -1), 0, 1);
                v_texCoord = a_texCoord;
            }
        `;

        // Фрагментный шейдер: берет цвет пикселя из текстуры
        const fsSource = `
            precision mediump float;
            varying vec2 v_texCoord;
            uniform sampler2D u_image;

            void main() {
                gl_FragColor = texture2D(u_image, v_texCoord);
            }
        `;

        const vs = this._compileShader(gl.VERTEX_SHADER, vsSource);
        const fs = this._compileShader(gl.FRAGMENT_SHADER, fsSource);

        this.program = gl.createProgram();
        gl.attachShader(this.program, vs);
        gl.attachShader(this.program, fs);
        gl.linkProgram(this.program);
        gl.useProgram(this.program);

        // Сохраняем ссылки на атрибуты и uniform-переменные
        this.locs = {
            position: gl.getAttribLocation(this.program, 'a_position'),
            texCoord: gl.getAttribLocation(this.program, 'a_texCoord'),
            resolution: gl.getUniformLocation(this.program, 'u_resolution'),
            translation: gl.getUniformLocation(this.program, 'u_translation'),
            scale: gl.getUniformLocation(this.program, 'u_scale'),
            rotation: gl.getUniformLocation(this.program, 'u_rotation'),
        };
    }

    _compileShader(type, source) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            console.error(gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    }

    _initBuffers() {
        const gl = this.gl;

        // Единичный квадрат с центром в (0, 0) для удобного вращения
        const positions = new Float32Array([
            -0.5, -0.5,   0.5, -0.5,  -0.5,  0.5,
            -0.5,  0.5,   0.5, -0.5,   0.5,  0.5,
        ]);

        const texCoords = new Float32Array([
            0.0, 0.0,  1.0, 0.0,  0.0, 1.0,
            0.0, 1.0,  1.0, 0.0,  1.0, 1.0,
        ]);

        this.posBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

        this.texBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.texBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, texCoords, gl.STATIC_DRAW);
    }

    // Асинхронная загрузка текстуры 64x64
    loadTexture(name, url) {
        return new Promise((resolve) => {
            const gl = this.gl;
            const texture = gl.createTexture();
            const image = new Image();

            image.onload = () => {
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
                
                // Так как спрайты 64x64 (степень двойки), используем NEAREST для четкой пиксельной графики
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

                this.textures[name] = texture;
                resolve(texture);
            };
            image.src = url;
        });
    }

    clear() {
        this.gl.viewport(0, 0, this.width, this.height);
        this.gl.clearColor(0, 0, 0, 1);
        this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    }

    drawSprite(textureName, x, y, width, height, rotation = 0) {
        const gl = this.gl;
        const texture = this.textures[textureName];
        if (!texture) return;

        gl.useProgram(this.program);

        // Привязка позиций
        gl.enableVertexAttribArray(this.locs.position);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
        gl.vertexAttribPointer(this.locs.position, 2, gl.FLOAT, false, 0, 0);

        // Привязка UV-координат
        gl.enableVertexAttribArray(this.locs.texCoord);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.texBuffer);
        gl.vertexAttribPointer(this.locs.texCoord, 2, gl.FLOAT, false, 0, 0);

        gl.uniform2f(this.locs.resolution, this.width, this.height);
        gl.uniform2f(this.locs.translation, x, y);
        gl.uniform2f(this.locs.scale, width, height);
        gl.uniform1f(this.locs.rotation, rotation);

        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
}
