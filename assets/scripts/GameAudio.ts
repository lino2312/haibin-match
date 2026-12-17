/** 浏览器里直接合成的贺岁背景乐和音效。不带音频文件，开关跟存档走。 */

type Prefs = { music: boolean; sfx: boolean };
type SfxName = 'tap' | 'swap' | 'bad' | 'clear' | 'win' | 'fail';

const MELODY = [523, 659, 784, 880, 784, 659, 587, 523, 440, 523, 587, 659, 784, 659, 587, 523];
const BEAT = 0.46;

class GameAudioBus {
    private ctx: AudioContext | null = null;
    private master: GainNode | null = null;
    private musicOn = true;
    private sfxOn = true;
    private playing = false;
    private step = 0;
    private nextAt = 0;
    private timer = 0;
    private armed = false;
    private pending: SfxName | null = null;
    private pendingCount = 1;

    /** 第一次点屏幕后再出声，避开浏览器的自动播放限制 */
    arm(read: () => Prefs) {
        const kick = () => {
            const p = read();
            this.musicOn = p.music;
            this.sfxOn = p.sfx;
            this.unlock();
        };
        if (this.armed) { kick(); return; }
        this.armed = true;
        window.addEventListener('pointerdown', kick, true);
        window.addEventListener('touchstart', kick, true);
    }

    setMusic(on: boolean) {
        this.musicOn = on;
        if (on) this.unlock();
        else this.stopMusic();
    }

    setSfx(on: boolean) { this.sfxOn = on; }

    play(name: SfxName, count = 1) {
        if (!this.sfxOn) return;
        this.pending = name;
        this.pendingCount = count;
        this.unlock();
    }

    /** resume 在手机上是异步的，必须等它变成 running 再排音符 */
    private unlock() {
        const ctx = this.ensure();
        if (!ctx) return;
        const go = () => {
            if (ctx.state !== 'running') return;
            if (this.musicOn) this.startMusic();
            if (this.pending && this.sfxOn) {
                const name = this.pending;
                const count = this.pendingCount;
                this.pending = null;
                this.playNow(name, count);
            }
        };
        if (ctx.state === 'running') go();
        else void ctx.resume().then(go);
    }

    private ensure(): AudioContext | null {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return null;
        if (!this.ctx) {
            this.ctx = new AC();
            this.master = this.ctx.createGain();
            this.master.gain.value = 0.9;
            this.master.connect(this.ctx.destination);
        }
        return this.ctx;
    }

    private startMusic() {
        const ctx = this.ctx;
        if (!ctx || ctx.state !== 'running' || this.playing) return;
        this.playing = true;
        this.nextAt = ctx.currentTime + 0.05;
        this.pump();
    }

    private stopMusic() {
        this.playing = false;
        if (this.timer) { window.clearTimeout(this.timer); this.timer = 0; }
    }

    private playNow(name: SfxName, count: number) {
        const ctx = this.ctx;
        if (!ctx) return;
        const t = ctx.currentTime + 0.02;
        if (name === 'tap') this.tick(t, 880, 0.07, 0.22);
        else if (name === 'swap') { this.tick(t, 494, 0.08, 0.18); this.tick(t + 0.07, 740, 0.09, 0.18); }
        else if (name === 'bad') this.tick(t, 196, 0.16, 0.2);
        else if (name === 'clear') {
            const notes = [523, 659, 784, 1046, 784, 1174];
            const n = Math.max(1, Math.min(notes.length, count >= 6 ? 4 : count >= 4 ? 3 : 2));
            for (let i = 0; i < n; i++) this.tick(t + i * 0.07, notes[i], 0.16, 0.2);
        } else if (name === 'win') {
            [523, 659, 784, 1046].forEach((f, i) => this.tick(t + i * 0.13, f, 0.28, 0.22));
        } else {
            this.tick(t, 392, 0.18, 0.2);
            this.tick(t + 0.16, 262, 0.32, 0.2);
        }
    }

    private pump = () => {
        const ctx = this.ctx;
        if (!this.playing || !ctx || ctx.state !== 'running') return;
        while (this.nextAt < ctx.currentTime + 0.4) {
            const f = MELODY[this.step % MELODY.length];
            this.tick(this.nextAt, f, 0.34, 0.16);
            if (this.step % 4 === 0) this.tick(this.nextAt, f / 2, 0.4, 0.1);
            this.step++;
            this.nextAt += BEAT;
        }
        this.timer = window.setTimeout(this.pump, 120);
    };

    private tick(time: number, freq: number, dur: number, peak: number) {
        const ctx = this.ctx;
        const master = this.master;
        if (!ctx || !master) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, time);
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(peak, time + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
        osc.connect(gain);
        gain.connect(master);
        osc.start(time);
        osc.stop(time + dur + 0.03);
    }
}

export const gameAudio = new GameAudioBus();
