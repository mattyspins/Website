module.exports = {
  rootDir: __dirname,
  testEnvironment: 'node',
  transform: {
    '^.+\\.tsx?$': 'ts-jest'
  },
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1'
  },
  testMatch: [
    '<rootDir>/tests/bot-api.test.ts'
  ],
  setupFiles: [],
  setupFilesAfterEnv: [],
  maxWorkers: 1,
  verbose: true
};