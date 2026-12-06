// Stands in for the engine's module in node scripts: the pure code under test never calls it.
export const atom = () => ({})
export const read = () => { throw new Error('no engine here') }
export const update = read
