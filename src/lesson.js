'use strict';
// Only used with a fresh practice battle. The clock keeps running for movement
// and effects, but a gate or a telegraph waits for the relevant input.
class Lesson {
  static level = 10; // First duel where Dawn can interrupt an attack.
  static names = ['Движение', 'Ворота', 'Умение героя', 'Уклонение', 'Парирование', 'Бой с боссом'];

  constructor(b) {
    this.b = b;
    this.step = 1;
    this.feedback = '';
    this.reserve = b.units.splice(0, 8);
    b.schedule = null;
    b.choices = [];
    b.gate = null;
    b.dawnEnabled = false;
    b.waveTimer = b.lootEvery = Infinity;
    // Keep a small, stationary front line for the first automatic volleys.
    this.line(b.units);
  }

  line(units) {
    const columns = Math.ceil(units.length / 2);
    units.forEach((u, i) => {
      u.type = u.speed = 0;
      u.y = 0.39 + 0.08 * (i % 2);
      u.x = (i - (units.length - 1) / 2) * 0.8 / columns;
    });
  }

  get aligned() {
    const b = this.b;
    return b.interruptWindow() && Math.abs(b.x - b.boss.x) <= b.dawnWidth;
  }

  // Keep the aim while the cursor travels across the bridge to the button.
  // A click, a drag or keyboard input can still reposition the squad.
  get holdAim() {
    return (this.step === 5 && this.inDanger()) || (this.step === 6 && this.aligned);
  }

  get goal() {
    if (this.feedback) return null;
    const b = this.b;
    if (this.step === 1) return -0.58;
    if (this.step === 2 && b.x < 0.18) return 0.58;
    if (this.step === 4 && this.inDanger()) return b.threats[0].x < 0 ? 0.6 : -0.6;
    if (this.step === 5 && !this.inDanger()) return b.threats[0].x;
    if (this.step === 6 && b.interruptWindow() && !this.aligned) return b.boss.x;
    return null;
  }

  inDanger() {
    const a = this.b.threats[0];
    return a && Math.abs(this.b.x - a.x) < a.radius;
  }

  task(touch, relative) {
    if (this.feedback) return this.feedback;
    const b = this.b;
    switch (this.step) {
      case 1:
        return touch
          ? relative ? 'Сдвиньте палец влево, к метке.' : 'Коснитесь поля слева от отряда.'
          : 'Ведите мышь влево или зажмите ← (A).';
      case 2:
        return b.x < 0.18 ? 'Перейдите вправо, под синие ворота.' : 'Оставайтесь справа, пока ворота идут к вам.';
      case 3:
        return touch ? 'Нажмите на светящийся «Звездопад».' : 'Нажмите пробел или кнопку «Звездопад».';
      case 4:
        return this.inDanger() ? 'Уведите отряд из красной полосы до удара.' : 'Останьтесь за краем полосы до удара.';
      case 5:
        if (!this.inDanger()) return 'Вернитесь в полосу, чтобы отбить удар.';
        if (!b.parryWindow()) return 'Дождитесь золотого кольца на щите.';
        return touch ? 'Нажмите на щит «Рубеж» сейчас!' : 'Нажмите Q или щит «Рубеж» сейчас!';
      case 6:
        if (!b.interruptWindow()) return 'Дождитесь атаки босса.';
        if (!this.aligned) return b.boss.x < b.x ? '← Сместитесь под босса.' : 'Сместитесь под босса →';
        return touch ? 'Сорвите атаку! Нажмите «Залп».' : 'Сорвите атаку! Нажмите E или «Залп».';
    }
  }

  complete(text) {
    this.feedback = text;
    this.until = this.b.time + 1.35;
  }

  next() {
    const b = this.b;
    this.feedback = '';
    this.step++;
    switch (this.step) {
      case 2:
        b.choices.push({
          t: b.time - 1.2,
          options: [{ kind: 'drain', v: 4, charge: 0 }, { kind: 'add', v: 7, charge: 0 }],
        });
        // Leave the two gate values stable while the player reads them.
        b.shot = Infinity;
        break;
      case 3:
        b.units.push(...this.reserve);
        this.line(b.units);
        b.skill = 0;
        break;
      case 4:
        b.units.length = 0;
        b.warn(b.x, 0.36, 2, 8, null);
        break;
      case 5:
        b.wallEnabled = true;
        b.chargeWall(3);
        b.warn(b.x, 0.44, 1.8, 8, null);
        break;
      case 6:
        b.wallEnabled = false;
        b.startDrill();
        // Let the squad use the counterattack and the shaman open with
        // his actual wind-up and fan of strikes.
        b.shot = 0;
        b.boss.attack = 1.45;
        break;
      default:
        b.status = 'trained';
    }
  }

  tick(dt, cast, wall, dawn) {
    const b = this.b;
    if (this.feedback) {
      b.tick(dt);
      if (b.time >= this.until) this.next();
      return;
    }
    const a = b.threats[0];
    switch (this.step) {
      case 2:
        if (b.x < 0.18) b.choices[0].t += dt;
        break;
      case 3:
        if (cast) {
          b.skillCast();
          this.complete('Звездопад бьёт по всем врагам на мосту.');
        }
        break;
      case 4: {
        // Battle.tick moves before impact. Guard a last-frame turn back
        // into the lane, but let a stationary squad just outside succeed.
        const returning = b.x < a.x ? b.target > a.x - a.radius : b.target < a.x + a.radius;
        if (this.inDanger() || (a.life <= dt && returning)) a.life = Math.max(a.life, 0.36);
        break;
      }
      case 5:
        a.life = Math.max(a.life, 0.36);
        if (wall && b.parryWindow()) {
          b.raiseWall();
          this.complete('Удар отражён! Следующие три залпа усилены.');
        }
        break;
      case 6:
        for (const strike of b.threats) strike.life = Math.max(strike.life, 0.72);
        if (dawn && this.aligned) {
          b.dawnShot();
          if (b.interrupts) this.complete('Атака сорвана! Босс оглушён.');
        } else if (this.aligned && b.x === b.target) return;
        break;
    }
    b.tick(dt);
    if (this.step === 6 && !b.dawnEnabled && b.interruptWindow()) {
      b.boss.attack = b.shot = Infinity;
      b.dawnEnabled = true;
      b.addLight(100);
    }
    if (this.step === 1 && b.x <= -0.43) this.complete('Отряд стреляет сам. Держите цель перед собой.');
    if (this.step === 2 && b.gateIndex) this.complete('К отряду присоединились семь лучников.');
    if (this.step === 4 && !b.threats.length) this.complete('Вы ушли от удара без потерь.');
  }
}
if (typeof module !== 'undefined') module.exports = Lesson;
