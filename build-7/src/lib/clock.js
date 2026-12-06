export function createClock(initialNow = Date.now) {
  let now = typeof initialNow === 'function'
    ? initialNow
    : () => new Date(initialNow).getTime();

  return {
    now() {
      const value = now();
      return value instanceof Date ? new Date(value) : new Date(value);
    },
    setNow(value) {
      const timestamp = value instanceof Date ? value.getTime() : new Date(value).getTime();
      if (Number.isNaN(timestamp)) throw new TypeError('Clock value must be a valid date');
      now = () => timestamp;
    },
    set(value) {
      this.setNow(value);
    },
  };
}

export const clock = createClock();
export const systemClock = clock;
