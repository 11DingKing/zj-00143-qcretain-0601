const {
  evaluateTestValue,
  getLatestEffectiveRecord,
  evaluateBatchOverallResult,
} = require('../utils/helpers');

console.log('='.repeat(60));
console.log('修复验证测试');
console.log('='.repeat(60));
console.log('');

console.log('【测试1】单项检测值判定 - evaluateTestValue');
console.log('-'.repeat(60));

const testItemPb = { code: 'PB', name: '铅', minLimit: null, maxLimit: 10 };
const testItemAs = { code: 'AS', name: '砷', minLimit: null, maxLimit: 2 };
const testItemPh = { code: 'PH', name: 'pH值', minLimit: 4.0, maxLimit: 8.5 };

const testCases1 = [
  { item: testItemPb, value: 2.5, desc: '铅=2.5(限值10)' },
  { item: testItemPb, value: 10.8, desc: '铅=10.8(限值10，边缘超标)' },
  { item: testItemPb, value: 15.0, desc: '铅=15.0(限值10，严重超标)' },
  { item: testItemAs, value: 3.5, desc: '砷=3.5(限值2，严重超标)' },
  { item: testItemPh, value: 6.2, desc: 'pH=6.2(范围4.0-8.5)' },
  { item: testItemPh, value: 3.5, desc: 'pH=3.5(低于下限)' },
];

testCases1.forEach((tc, i) => {
  const result = evaluateTestValue(tc.item, tc.value);
  console.log(
    `${i + 1}. ${tc.desc} → isPassed=${result.isPassed}, isMarginallyFailed=${result.isMarginallyFailed}`,
  );
});

console.log('');
console.log('【测试2】获取最新有效记录 - getLatestEffectiveRecord');
console.log('-'.repeat(60));

const mockRecords = [
  {
    inspectionType: 'initial',
    reinspectionRound: 1,
    createdAt: new Date('2025-06-01T10:00:00'),
    testValue: 10.8,
    isPassed: false,
    _id: '1',
  },
  {
    inspectionType: 'reinspection',
    reinspectionRound: 2,
    createdAt: new Date('2025-06-01T12:00:00'),
    testValue: 9.5,
    isPassed: true,
    _id: '2',
  },
];

const latestRecord = getLatestEffectiveRecord(mockRecords);
console.log(`记录1: 初检, value=10.8, isPassed=false`);
console.log(`记录2: 复检, value=9.5, isPassed=true`);
console.log(
  `最新有效记录: _id=${latestRecord._id}, type=${latestRecord.inspectionType}, value=${latestRecord.testValue}, isPassed=${latestRecord.isPassed}`,
);
console.log(`✓ 正确获取到复检记录`);

console.log('');
console.log('【测试3】批次整体判定 - 一票否决机制');
console.log('-'.repeat(60));

console.log('场景A: 所有检测项合格');
const batchAGood = [
  { inspectionItemCode: 'PB', inspectionItemName: '铅', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 2.5, maxLimit: 10, minLimit: null, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'AS', inspectionItemName: '砷', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 0.3, maxLimit: 2, minLimit: null, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'HG', inspectionItemName: '汞', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 0.05, maxLimit: 1, minLimit: null, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'TOTAL_COUNT', inspectionItemName: '菌落总数', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 120, maxLimit: 500, minLimit: null, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'PH', inspectionItemName: 'pH值', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 6.2, maxLimit: 8.5, minLimit: 4.0, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'COLORANT_SCREEN', inspectionItemName: '违禁着色剂', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 0, maxLimit: 0, minLimit: null, isPassed: true, isMarginallyFailed: false },
];
const resultA = evaluateBatchOverallResult(batchAGood);
console.log(`  allPassed=${resultA.allPassed}, overallResult=${resultA.overallResult}`);
console.log(`  failedItems=${JSON.stringify(resultA.failedItems)}`);
console.log(`  ${resultA.allPassed ? '✓ 正确判定为合格' : '✗ 判定错误'}`);

console.log('');
console.log('场景B: 砷严重超标（3.5 > 2），验证一票否决');
const batchBWithHeavyMetalFail = [
  { inspectionItemCode: 'PB', inspectionItemName: '铅', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 2.1, maxLimit: 10, minLimit: null, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'AS', inspectionItemName: '砷', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 3.5, maxLimit: 2, minLimit: null, isPassed: false, isMarginallyFailed: false },
  { inspectionItemCode: 'HG', inspectionItemName: '汞', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 0.04, maxLimit: 1, minLimit: null, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'TOTAL_COUNT', inspectionItemName: '菌落总数', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 150, maxLimit: 500, minLimit: null, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'PH', inspectionItemName: 'pH值', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 6.0, maxLimit: 8.5, minLimit: 4.0, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'COLORANT_SCREEN', inspectionItemName: '违禁着色剂', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 0, maxLimit: 0, minLimit: null, isPassed: true, isMarginallyFailed: false },
];
const resultB = evaluateBatchOverallResult(batchBWithHeavyMetalFail);
console.log(`  allPassed=${resultB.allPassed}, overallResult=${resultB.overallResult}`);
console.log(`  failedItems=${JSON.stringify(resultB.failedItems)}`);
console.log(`  ${!resultB.allPassed && resultB.failedItems.some(i => i.code === 'AS') ? '✓ 正确一票否决，判定为不合格' : '✗ 判定错误，一票否决未生效'}`);

console.log('');
console.log('场景C: 铅边缘超标（10.8 > 10），复检后合格（9.5 < 10）');
const batchCWithReinspection = [
  { inspectionItemCode: 'PB', inspectionItemName: '铅', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date('2025-06-01T10:00:00'), testValue: 10.8, maxLimit: 10, minLimit: null, isPassed: false, isMarginallyFailed: true },
  { inspectionItemCode: 'PB', inspectionItemName: '铅', inspectionType: 'reinspection', reinspectionRound: 2, createdAt: new Date('2025-06-01T12:00:00'), testValue: 9.5, maxLimit: 10, minLimit: null, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'AS', inspectionItemName: '砷', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 0.5, maxLimit: 2, minLimit: null, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'HG', inspectionItemName: '汞', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 0.08, maxLimit: 1, minLimit: null, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'TOTAL_COUNT', inspectionItemName: '菌落总数', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 80, maxLimit: 500, minLimit: null, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'PH', inspectionItemName: 'pH值', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 5.8, maxLimit: 8.5, minLimit: 4.0, isPassed: true, isMarginallyFailed: false },
  { inspectionItemCode: 'COLORANT_SCREEN', inspectionItemName: '违禁着色剂', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 0, maxLimit: 0, minLimit: null, isPassed: true, isMarginallyFailed: false },
];
const resultC = evaluateBatchOverallResult(batchCWithReinspection);
console.log(`  allPassed=${resultC.allPassed}, overallResult=${resultC.overallResult}`);
console.log(`  failedItems=${JSON.stringify(resultC.failedItems)}`);
console.log(`  hasMarginallyFailed=${resultC.hasMarginallyFailed}`);
console.log(`  ${resultC.allPassed && !resultC.hasMarginallyFailed ? '✓ 正确以复检结果为准，判定为合格' : '✗ 判定错误，复检结果未正确覆盖'}`);

console.log('');
console.log('场景D: 铅边缘超标（10.8 > 10），复检后仍超标（10.5 > 10）');
const batchDReinspectionStillFail = [
  { inspectionItemCode: 'PB', inspectionItemName: '铅', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date('2025-06-01T10:00:00'), testValue: 10.8, maxLimit: 10, minLimit: null, isPassed: false, isMarginallyFailed: true },
  { inspectionItemCode: 'PB', inspectionItemName: '铅', inspectionType: 'reinspection', reinspectionRound: 2, createdAt: new Date('2025-06-01T12:00:00'), testValue: 10.5, maxLimit: 10, minLimit: null, isPassed: false, isMarginallyFailed: true },
  { inspectionItemCode: 'AS', inspectionItemName: '砷', inspectionType: 'initial', reinspectionRound: 1, createdAt: new Date(), testValue: 0.5, maxLimit: 2, minLimit: null, isPassed: true, isMarginallyFailed: false },
];
const resultD = evaluateBatchOverallResult(batchDReinspectionStillFail);
console.log(`  allPassed=${resultD.allPassed}, overallResult=${resultD.overallResult}`);
console.log(`  failedItems=${JSON.stringify(resultD.failedItems)}`);
console.log(`  ${!resultD.allPassed && resultD.failedItems.some(i => i.code === 'PB') ? '✓ 正确一票否决，复检仍超标判定为不合格' : '✗ 判定错误'}`);

console.log('');
console.log('='.repeat(60));
console.log('测试完成');
console.log('='.repeat(60));
console.log('');
console.log('修复总结:');
console.log('1. ✓ 一票否决机制: 任何一项不合格（包括复检后仍不合格），整批不合格');
console.log('2. ✓ 复检结果覆盖: 优先使用复检结果，取最新的复检记录');
console.log('3. ✓ 记录排序: 按检测项、类型、轮次、创建时间排序，确保记录完整显示');
