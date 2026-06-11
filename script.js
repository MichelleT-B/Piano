// ==========================================
// 1. CONTEXTO DE AUDIO Y ENRUTAMIENTO GLOBAL
// ==========================================
let audioCtx = null;
let analyserNode = null;
let lowpassFilter = null;
let highpassFilter = null;

const canvas = document.getElementById('oscilloscope');
const canvasCtx = canvas.getContext('2d');

function initAudioGlobal() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        analyserNode = audioCtx.createAnalyser();
        analyserNode.fftSize = 2048;

        // Creación e interconexión de Filtros Colectivos
        lowpassFilter = audioCtx.createBiquadFilter();
        lowpassFilter.type = 'lowpass';
        lowpassFilter.frequency.setValueAtTime(document.getElementById('filter-lp').value, audioCtx.currentTime);

        highpassFilter = audioCtx.createBiquadFilter();
        highpassFilter.type = 'highpass';
        highpassFilter.frequency.setValueAtTime(document.getElementById('filter-hp').value, audioCtx.currentTime);

        // Enrutamiento en cascada: Sintetizadores -> Filtro LP -> Filtro HP -> Analizador -> Bocinas
        lowpassFilter.connect(highpassFilter);
        highpassFilter.connect(analyserNode);
        analyserNode.connect(audioCtx.destination);

        drawVisualizer(); 
    }
}

// Escuchas en tiempo real para modificar los filtros colectivos
document.getElementById('filter-lp').addEventListener('input', (e) => {
    document.getElementById('lp-val').textContent = e.target.value;
    if (lowpassFilter) lowpassFilter.frequency.setValueAtTime(e.target.value, audioCtx.currentTime);
});
document.getElementById('filter-hp').addEventListener('input', (e) => {
    document.getElementById('hp-val').textContent = e.target.value;
    if (highpassFilter) highpassFilter.frequency.setValueAtTime(e.target.value, audioCtx.currentTime);
});

// ==========================================
// 2. LÓGICA DEL GENERADOR SIMPLE 2
// ==========================================
function setupGenerator2() {
    const playBtn = document.getElementById('play-btn-2');
    const freqSlider = document.getElementById('frequency-2');
    const freqVal = document.getElementById('freq-val-2');
    const volSlider = document.getElementById('volume-2');
    const volVal = document.getElementById('vol-val-2');
    const waveTypeSelect = document.getElementById('wave-type-2');

    let oscillator = null;
    let gainNode = null;
    let isPlaying = false;

    playBtn.addEventListener('click', () => {
        initAudioGlobal();
        if (!isPlaying) {
            oscillator = audioCtx.createOscillator();
            gainNode = audioCtx.createGain();

            oscillator.type = waveTypeSelect.value;
            oscillator.frequency.setValueAtTime(freqSlider.value, audioCtx.currentTime);
            gainNode.gain.setValueAtTime((volSlider.value / 100) * 0.15, audioCtx.currentTime);

            oscillator.connect(gainNode);
            // El Generador 2 entra directo al filtro colectivo
            gainNode.connect(lowpassFilter); 
            oscillator.start();

            playBtn.textContent = 'Detener Tono 2';
            playBtn.classList.add('playing');
            isPlaying = true;
        } else {
            if (oscillator) { oscillator.stop(); oscillator.disconnect(); oscillator = null; }
            playBtn.textContent = 'Iniciar Tono 2';
            playBtn.classList.remove('playing');
            isPlaying = false;
        }
    });

    freqSlider.addEventListener('input', (e) => {
        freqVal.textContent = e.target.value;
        if (isPlaying && oscillator) oscillator.frequency.setValueAtTime(e.target.value, audioCtx.currentTime);
    });
    volSlider.addEventListener('input', (e) => {
        volVal.textContent = e.target.value;
        if (isPlaying && gainNode) gainNode.gain.setValueAtTime((e.target.value / 100) * 0.15, audioCtx.currentTime);
    });
    waveTypeSelect.addEventListener('change', (e) => {
        if (isPlaying && oscillator) oscillator.type = e.target.value;
    });
}
setupGenerator2();


// ==========================================
// 3. LÓGICA DEL SINTETIZADOR POLIFÓNICO CON ADSR Y LFO
// ==========================================
const NOTE_FREQUENCIES = {
    "C4": 261.63, "C#4": 277.18, "D4": 293.66, "D#4": 311.13, "E4": 329.63,
    "F4": 349.23, "F#4": 369.99, "G4": 392.00, "G#4": 415.30, "A4": 440.00,
    "A#4": 466.16, "B4": 493.88, "C5": 523.25, "C#5": 554.37, "D5": 587.33,
    "D#5": 622.25, "E5": 659.25
};

const allKeys = document.querySelectorAll('.key');
const activeOscillators = {};

// Captura de valores de la interfaz para el ADSR e indicadores visuales
const getADSR = () => ({
    attack: parseFloat(document.getElementById('env-attack').value),
    decay: parseFloat(document.getElementById('env-decay').value),
    sustain: parseFloat(document.getElementById('env-sustain').value),
    release: parseFloat(document.getElementById('env-release').value)
});

// Sincronizar texto de los sliders ADSR y LFO
['env-attack','env-decay','env-sustain','env-release','volume-1','lfo-freq','lfo-depth'].forEach(id => {
    document.getElementById(id).addEventListener('input', (e) => {
        const valId = id.replace('env-', '').replace('-1', '') + '-val';
        const display = document.getElementById(valId);
        if(display) display.textContent = e.target.value;
    });
});

function playNote(keyElement) {
    if (!keyElement) return;
    initAudioGlobal();

    const note = keyElement.getAttribute('data-note');
    const keyBind = keyElement.getAttribute('data-key');

    if (activeOscillators[keyBind]) return; 

    const baseFreq = NOTE_FREQUENCIES[note];
    const waveType = document.getElementById('wave-type-1').value;
    const masterVol = (document.getElementById('volume-1').value / 100) * (document.getElementById('piano-volume').value / 100) * 0.3;
    const adsr = getADSR();

    const osc = audioCtx.createOscillator();
    const voiceGain = audioCtx.createGain();
    osc.type = waveType;
    osc.frequency.setValueAtTime(baseFreq, audioCtx.currentTime);

    // Conexión de voz básica
    osc.connect(voiceGain);
    voiceGain.connect(lowpassFilter);

    // --------------------------------------------------------
    // SISTEMA DE ASIGNACIÓN INTERACTIVA DEL LFO
    // --------------------------------------------------------
    let lfo = null;
    let lfoGain = null;
    const lfoTarget = document.getElementById('lfo-target').value;
    const lfoDepthPct = parseFloat(document.getElementById('lfo-depth').value) / 100;

    if (lfoTarget !== 'none') {
        lfo = audioCtx.createOscillator();
        lfoGain = audioCtx.createGain();
        lfo.type = document.getElementById('lfo-wave').value;
        lfo.frequency.setValueAtTime(parseFloat(document.getElementById('lfo-freq').value), audioCtx.currentTime);

        if (lfoTarget === 'pitch') {
            // Modulación de frecuencia (Vibrato) -> Afecta los hercios del oscilador
            lfoGain.gain.setValueAtTime(baseFreq * 0.08 * lfoDepthPct, audioCtx.currentTime);
            lfo.connect(lfoGain);
            lfoGain.connect(osc.frequency);
        } else if (lfoTarget === 'filter') {
            // Modulación del filtro (Wah-Wah) -> Afecta los hercios del Filtro pasa bajos
            lfoGain.gain.setValueAtTime(4000 * lfoDepthPct, audioCtx.currentTime);
            lfo.connect(lfoGain);
            lfoGain.connect(lowpassFilter.frequency);
        } else if (lfoTarget === 'volume') {
            // Modulación de amplitud (Tremolo) -> Afecta los hercios/ganancia de la voz
            lfoGain.gain.setValueAtTime(masterVol * 0.8 * lfoDepthPct, audioCtx.currentTime);
            lfo.connect(lfoGain);
            lfoGain.connect(voiceGain.gain);
        }
        lfo.start();
    }

    // --------------------------------------------------------
    // DISPARO DE LA ENVOLVENTE (ATTACK, DECAY, SUSTAIN)
    // --------------------------------------------------------
    const now = audioCtx.currentTime;
    voiceGain.gain.setValueAtTime(0, now);
    // Etapa de Attack
    voiceGain.gain.linearRampToValueAtTime(masterVol, now + adsr.attack);
    // Etapa de Decay hasta llegar al nivel de Sustain
    voiceGain.gain.linearRampToValueAtTime(masterVol * adsr.sustain, now + adsr.attack + adsr.decay);

    osc.start();
    keyElement.classList.add('active');

    activeOscillators[keyBind] = {
        oscillator: osc,
        gainNode: voiceGain,
        lfoNode: lfo,
        lfoGainNode: lfoGain,
        maxVol: masterVol
    };
}

function stopNote(keyElement) {
    if (!keyElement) return;
    const keyBind = keyElement.getAttribute('data-key');
    const instance = activeOscillators[keyBind];

    if (instance) {
        const now = audioCtx.currentTime;
        const adsr = getADSR();

        // --------------------------------------------------------
        // DISPARO DE LA ENVOLVENTE (RELEASE)
        // --------------------------------------------------------
        instance.gainNode.gain.cancelScheduledValues(now);
        instance.gainNode.gain.setValueAtTime(instance.gainNode.gain.value, now);
        // Baja a cero de acuerdo al tiempo fijado en el control de Release
        instance.gainNode.gain.linearRampToValueAtTime(0, now + adsr.release);

        setTimeout(() => {
            try {
                instance.oscillator.stop();
                instance.oscillator.disconnect();
                instance.gainNode.disconnect();
                if(instance.lfoNode) {
                    instance.lfoNode.stop();
                    instance.lfoNode.disconnect();
                    instance.lfoGainNode.disconnect();
                }
            } catch(e) {}
        }, adsr.release * 1000 + 50);

        keyElement.classList.remove('active');
        delete activeOscillators[keyBind];
    }
}

// Vinculación de eventos físicos y ratón
window.addEventListener('keydown', (e) => {
    const key = e.key === ';' ? ';' : e.key.toLowerCase();
    const targetKey = document.querySelector(`.key[data-key="${key}"]`);
    if (targetKey) playNote(targetKey);
});
window.addEventListener('keyup', (e) => {
    const key = e.key === ';' ? ';' : e.key.toLowerCase();
    const targetKey = document.querySelector(`.key[data-key="${key}"]`);
    if (targetKey) stopNote(targetKey);
});
allKeys.forEach(key => {
    key.addEventListener('mousedown', () => playNote(key));
    key.addEventListener('mouseup', () => stopNote(key));
    key.addEventListener('mouseleave', () => stopNote(key));
});
document.getElementById('show-keys').addEventListener('change', (e) => {
    const container = document.querySelector('.piano-keys');
    if (e.target.checked) container.classList.remove('hide-names');
    else container.classList.add('hide-names');
});

// ==========================================
// 4. BUCLE DE DIBUJO DEL OSCILOSCOPIO
// ==========================================
function drawVisualizer() {
    requestAnimationFrame(drawVisualizer);
    if (!analyserNode) return;

    canvas.width = canvas.clientWidth;
    canvas.height = canvas.clientHeight;

    const bufferLength = analyserNode.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    analyserNode.getByteTimeDomainData(dataArray);

    canvasCtx.fillStyle = '#111111';
    canvasCtx.fillRect(0, 0, canvas.width, canvas.height);

    canvasCtx.lineWidth = 2.5;
    canvasCtx.strokeStyle = '#00ff66'; 
    canvasCtx.beginPath();

    const sliceWidth = canvas.width * 1.0 / bufferLength;
    let x = 0;

    for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = v * canvas.height / 2;
        if (i === 0) canvasCtx.moveTo(x, y);
        else canvasCtx.lineTo(x, y);
        x += sliceWidth;
    }
    canvasCtx.lineTo(canvas.width, canvas.height / 2);
    canvasCtx.stroke();
}