# 生产批次质控链路说明文档

> 本文档归档说明一个生产批次从检验录入到放行、留样、日后召回追溯的完整规则链路。
> 接手人员可照此文挡理解整套质控逻辑。

---

## 一、核心数据模型一览

| 模型 | 文件 | 职责 |
|------|------|------|
| Batch | [Batch.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/Batch.js) | 生产批次主记录，承载批次号、产品信息与状态流转 |
| InspectionItem | [InspectionItem.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/InspectionItem.js) | 检验项目清单定义（重金属/微生物/pH/着色剂四类） |
| InspectionRecord | [InspectionRecord.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/InspectionRecord.js) | 每一项检测的实测值与合格判定结果（初检/复检） |
| InspectionReport | [InspectionReport.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/InspectionReport.js) | 出厂检验报告，汇总整批全部项目的最终判定 |
| RetentionSample | [RetentionSample.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/RetentionSample.js) | 留样记录，含存放位置、到期日、在库状态流转 |
| ReinspectionRequest | [ReinspectionRequest.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/ReinspectionRequest.js) | 初检边缘超标时的复检申请与审批 |
| RetentionReinspection | [RetentionReinspection.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/RetentionReinspection.js) | 留样期内的复检记录 |
| RetentionReminder | [RetentionReminder.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/RetentionReminder.js) | 留样到期前的提醒工单（复检/销毁） |
| DestructionRecord | [DestructionRecord.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/DestructionRecord.js) | 留样销毁记录 |

---

## 二、批次状态枚举与含义

批次 `status` 字段（定义于 [Batch.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/Batch.js#L29-L34)）：

| 状态 | 英文枚举 | 含义 |
|------|----------|------|
| 待检测 | `pending_inspection` | 批次已创建，尚未开始录入检测结果 |
| 检测中 | `inspecting` | 检测结果正在录入（此为中间态，代码实际由 `inspectionStatus` 辅助） |
| 合格 | `qualified` | 所有检测项目最终判定全部合格 |
| 不合格 | `unqualified` | 存在任一项目最终判定不合格 |
| 已放行 | `released` | 合格批次完成留样登记后批准出厂 |
| 已召回 | `recalled` | 已放行批次因质量问题被召回 |

批次 `inspectionStatus` 辅助字段（定义于 [Batch.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/Batch.js#L35-L39)）：

| 状态 | 英文枚举 | 含义 |
|------|----------|------|
| 未开始 | `not_started` | 尚未提交任何检测结果 |
| 进行中 | `in_progress` | 已提交检测结果，正在处理 |
| 已完成 | `completed` | 检测流程结束（含初检与复检） |
| 复检中 | `reinspecting` | 存在边缘超标项目，复检流程进行中 |

---

## 三、完整链路：从检验录入到追溯

### 3.1 批次创建

调用 [batchController.createBatch](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/batchController.js#L10-L60)，录入批次号、产品名称、注册证号、生产日期、批量、生产线等信息。批次创建后：

- `status` = `pending_inspection`
- `inspectionStatus` = `not_started`

**约束**：批次号全局唯一；已开始检测的批次不允许修改基本信息或删除。

### 3.2 提交检测结果 → 逐项判定

调用 [inspectionController.submitInspection](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/inspectionController.js#L106-L239)，一次性提交该批次所有检测项目的实测值。

**关键规则**：

1. **必须覆盖全部启用的检验项目**：系统从 `InspectionItem`（`isActive: true`）中取出全部项目，提交时缺少任何一个都会被拒绝。
2. **逐项判定逻辑**（[helpers.evaluateTestValue](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/utils/helpers.js#L3-L26)）：
   - 若实测值 < `minLimit` → 不合格
   - 若实测值 > `maxLimit` → 不合格
   - 否则 → 合格
3. **边缘超标标记**：不合格项中，若超出限值的比例 ≤ `marginThreshold`（默认 10%），则额外标记 `isMarginallyFailed = true`。这类项目有资格申请复检。

### 3.3 一票否决：整批判定

所有检测记录写入后，调用 [helpers.evaluateBatchOverallResult](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/utils/helpers.js#L46-L84)：

1. 将全部 `InspectionRecord` 按 `inspectionItemCode` 分组。
2. 每组取**最终生效记录**（[getLatestEffectiveRecord](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/utils/helpers.js#L28-L44)）：优先取复检记录，其次取最新轮次、最新时间。
3. **任一项目最终记录 `isPassed = false` → 整批 `unqualified`**，即一票否决。
4. 全部项目 `isPassed = true` → 整批 `qualified`。

判定完成后批次状态直接更新为 `qualified` 或 `unqualified`。

### 3.4 边缘超标复检流程

若批次存在边缘超标项（`isMarginallyFailed = true`），可进入复检流程：

1. **申请复检**：[reinspectionController.createReinspectionRequest](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/reinspectionController.js#L14-L88)——只有边缘超标的初检记录才能申请，且每个检测项目只能复检一次。
2. **审批**：[approveReinspection](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/reinspectionController.js#L158-L190) 或 [rejectReinspection](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/reinspectionController.js#L192-L237)。驳回后若无其他待处理复检申请，批次 `inspectionStatus` 恢复为 `completed`。
3. **录入复检结果**：[submitReinspectionResult](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/reinspectionController.js#L239-L337)——复检结果生成新的 `InspectionRecord`（`inspectionType: "reinspection"`），然后重新对整批所有记录执行 `evaluateBatchOverallResult`，更新批次最终状态。

**复检结果可能逆转**：若复检合格，该项目的最终生效记录变为合格，整批可能从 `unqualified` 变为 `qualified`。

### 3.5 合格批次 → 留样登记

检测完成时系统会自动创建一条默认的 `RetentionSample` 记录（[inspectionController.submitInspection](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/inspectionController.js#L200-L227)）：

- 合格批次 → 留样状态 `in_storage`
- 不合格批次 → 留样状态 `pending_destruction`

之后可通过 [retentionController.createRetentionSample](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/retentionController.js#L6-L81) 补全存放位置、架位、留样数量、观察期（默认 180 天）等信息。**只有合格或已放行批次才能正式留样**。

### 3.6 合格批次 → 放行

调用 [batchController.releaseBatch](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/batchController.js#L245-L275)：

**前置条件**：
1. 批次 `status` 必须为 `qualified`
2. 必须已完成留样登记（存在 `in_storage` 状态的 `RetentionSample`）

放行后 `status` → `released`，记录 `releasedAt` 时间戳。

### 3.7 生成出厂检验报告

调用 [inspectionController.generateInspectionReport](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/inspectionController.js#L342-L429)：

**前置条件**：批次状态为 `qualified` 或 `released`。

报告汇总：
- 批次基本信息（批次号、产品名、注册证号、生产日期、批量、生产线）
- 每个检验项目的最终生效结果（含是否经过复检）
- 整体判定结论
- 检验员、审核人、签发日期
- 报告编号格式：`QC-{生产日期YYYYMMDD}-{4位随机数}`

每批只能生成一份报告。

### 3.8 留样生命周期

留样状态（定义于 [RetentionSample.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/models/RetentionSample.js#L54-L65)）：

| 状态 | 英文枚举 | 含义 |
|------|----------|------|
| 在库 | `in_storage` | 留样正常存放 |
| 待复检 | `pending_reinspection` | 临期自动或人工触发复检 |
| 已复检 | `reinspected` | 复检完成（短态，1 秒后自动恢复在库） |
| 待销毁 | `pending_destruction` | 即将到期或复检不合格，待销毁 |
| 已销毁 | `destroyed` | 销毁完成，终态 |
| 召回使用 | `used_for_recall` | 批次被召回时留样被标记，终态 |
| 已逾期 | `overdue` | 超过到期日未处理 |

**到期提醒机制**（[retentionExpiryController.generateExpiryReminders](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/retentionExpiryController.js#L6-L106)）：
- 距到期 ≤ 30 天 → 生成复检提醒，留样状态转 `pending_reinspection`
- 距到期 ≤ 7 天 → 生成销毁提醒，留样状态转 `pending_destruction`
- 已逾期 → 标记 `overdue`，生成销毁提醒

**留样复检**（[retentionExpiryController.submitReinspection](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/retentionExpiryController.js#L261-L373)）：
- 结果为 `normal` → 继续留样或延期
- 结果为 `abnormal` → 转待销毁
- 结果为 `recheck_required` → 需再次核查

**留样销毁**（[retentionExpiryController.submitDestruction](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/retentionExpiryController.js#L375-L488)）：
- 销毁方式：焚烧 / 化学处理 / 填埋 / 其他
- 需记录操作人、监督人、见证人
- 销毁完成后留样状态为 `destroyed`，终态

### 3.9 召回与追溯

#### 批次召回

调用 [batchController.recallBatch](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/batchController.js#L277-L325)：

**前置条件**：批次 `status` 必须为 `released`。

召回时联动操作：
1. 批次 `status` → `recalled`，记录 `recalledAt` 和 `recallReason`
2. 关联留样 `status` → `used_for_recall`
3. 关联检验报告 `isUsedForRecall = true`，生成召回引用编号

#### 追溯查询

调用 [traceController.traceByBatchNo](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/traceController.js#L11-L187)，凭批次号一路反查，系统自动构建时间线（`traceChain`），包含：

| 步骤 | 查询数据源 | 追溯信息 |
|------|-----------|---------|
| 批次创建 | Batch.createdAt | 批次号、产品、数量 |
| 开始检测 | InspectionRecord.createdAt | 首条检测记录 |
| 复检申请 | ReinspectionRequest | 项目、初检值、超标量、原因 |
| 复检审批 | ReinspectionRequest.approvedAt | 审批人、结果 |
| 复检完成 | ReinspectionRequest.completedAt | 复检结果 |
| 检测完成 | Batch.updatedAt | 整批合格/不合格判定 |
| 留样登记 | RetentionSample.createdAt | 数量、位置、架位 |
| 批次放行 | Batch.releasedAt | 放行时间 |
| 报告生成 | InspectionReport.issuedAt | 报告编号 |
| 批次召回 | Batch.recalledAt | 召回原因 |

也支持通过检验报告编号追溯（[traceByReportNo](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/traceController.js#L189-L213)）和模糊搜索（[getQuickSearch](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/traceController.js#L215-L264)）。

---

## 四、批次状态流转图

```mermaid
stateDiagram-v2
    direction TB

    [*] --> pending_inspection : 创建批次

    pending_inspection --> inspecting : 提交检测结果\n(inspectionStatus→in_progress)

    inspecting --> qualified : 所有项目最终判定合格\n(evaluateBatchOverallResult)
    inspecting --> unqualified : 任一项目最终判定不合格\n(一票否决)

    unqualified --> reinspecting : 边缘超标项申请复检\n(inspectionStatus→reinspecting)
    reinspecting --> qualified : 复检后全部项目合格
    reinspecting --> unqualified : 复检后仍有不合格项

    qualified --> released : 放行\n(须完成留样登记)

    released --> recalled : 召回\n(填写召回原因)

    recalled --> [*]

    note right of pending_inspection
        inspectionStatus: not_started
    end note

    note right of inspecting
        inspectionStatus: in_progress
    end note

    note right of reinspecting
        inspectionStatus: reinspecting
        仅边缘超标项(isMarginallyFailed)
        可申请复检，每项限一次
    end note

    note left of qualified
        可生成出厂检验报告
        可登记留样
    end note

    note left of released
        可生成出厂检验报告
        可被召回
    end note
```

---

## 五、追溯关系图

```mermaid
erDiagram
    Batch ||--o{ InspectionRecord : "1:N 检测记录"
    Batch ||--o| RetentionSample : "1:1 留样"
    Batch ||--o| InspectionReport : "1:1 检验报告"
    Batch ||--o{ ReinspectionRequest : "1:N 复检申请"
    InspectionRecord ||--o| ReinspectionRequest : "N:1 初检记录→复检申请"
    ReinspectionRequest ||--o| InspectionRecord : "1:1 复检记录"
    RetentionSample ||--o{ RetentionReminder : "1:N 到期提醒"
    RetentionSample ||--o{ RetentionReinspection : "1:N 留样复检"
    RetentionSample ||--o| DestructionRecord : "1:N 销毁记录"
    RetentionReminder ||--o| RetentionReinspection : "关联复检"
    RetentionReminder ||--o| DestructionRecord : "关联销毁"
    InspectionItem ||--o{ InspectionRecord : "1:N 被检测"

    Batch {
        ObjectId _id PK
        String batchNo UK "批次号(追溯主键)"
        String productName "产品名称"
        String registrationNo "注册证号"
        Date productionDate "生产日期"
        Number batchSize "批量"
        String productionLine "生产线"
        String status "批次状态"
        String inspectionStatus "检测状态"
        Boolean isMarginallyFailed "含边缘超标项"
        Boolean reinspectionApplied "已申请复检"
        Date releasedAt "放行时间"
        Date recalledAt "召回时间"
        String recallReason "召回原因"
    }

    InspectionItem {
        ObjectId _id PK
        String code UK "项目编码"
        String name "项目名称"
        String category "类别(heavy_metal/microbe/ph/colorant)"
        String unit "单位"
        Number minLimit "下限"
        Number maxLimit "上限"
        Boolean isActive "是否启用"
    }

    InspectionRecord {
        ObjectId _id PK
        ObjectId batchId FK "关联批次"
        ObjectId inspectionItemId FK "关联检验项目"
        String inspectionItemCode "项目编码"
        String inspectionItemName "项目名称"
        String inspectionType "initial/reinspection"
        Number reinspectionRound "复检轮次"
        Number testValue "实测值"
        String unit "单位"
        Number minLimit "下限"
        Number maxLimit "上限"
        Boolean isPassed "是否合格"
        Boolean isMarginallyFailed "是否边缘超标"
        Number marginThreshold "边缘阈值(默认0.1)"
        String testedBy "检测人"
        Date testedAt "检测时间"
    }

    InspectionReport {
        ObjectId _id PK
        String reportNo UK "报告编号(QC-YYYYMMDD-XXXX)"
        ObjectId batchId FK "关联批次"
        String batchNo "批次号"
        String overallResult "qualified/unqualified"
        Date issuedAt "签发日期"
        Boolean isUsedForRecall "是否用于召回"
        String recallReference "召回引用编号"
    }

    RetentionSample {
        ObjectId _id PK
        ObjectId batchId FK UK "关联批次"
        String batchNo "批次号"
        Number sampleQuantity "留样数量"
        String storageLocation "存放位置"
        String shelfPosition "架位"
        Date retentionStartDate "留样开始日期"
        Number observationPeriodDays "观察期(默认180天)"
        Date expiryDate "到期日"
        String status "留样状态"
        Boolean isExpiringSoon "临期标记"
        Boolean isExpired "已到期"
        Boolean isOverdue "已逾期"
        String processingPriority "处理优先级(normal/urgent/overdue)"
    }

    ReinspectionRequest {
        ObjectId _id PK
        ObjectId batchId FK "关联批次"
        ObjectId inspectionRecordId FK "初检记录"
        String inspectionItemCode "项目编码"
        Number initialTestValue "初检值"
        Number maxLimit "上限"
        Number marginExceeded "超标量"
        String reason "申请原因"
        String status "pending/approved/rejected/completed"
        ObjectId reinspectionRecordId FK "复检记录"
    }

    RetentionReinspection {
        ObjectId _id PK
        ObjectId retentionSampleId FK "关联留样"
        ObjectId batchId FK "关联批次"
        Date reinspectionDate "复检日期"
        String overallResult "normal/abnormal/recheck_required"
        String nextAction "continue_storage/destroy/extended_retention"
    }

    RetentionReminder {
        ObjectId _id PK
        ObjectId retentionSampleId FK "关联留样"
        ObjectId batchId FK "关联批次"
        String reminderType "reinspection/destruction"
        String priority "normal/urgent/overdue"
        Date expiryDate "到期日"
        String status "pending/processing/completed/cancelled"
    }

    DestructionRecord {
        ObjectId _id PK
        ObjectId retentionSampleId FK "关联留样"
        ObjectId batchId FK "关联批次"
        String destructionNo UK "销毁编号(DS-YYYYMMDD-XXXX)"
        String destructionReason "expired/reinspection_abnormal/manual_destruction/recall_used"
        String destructionMethod "incineration/chemical_treatment/burial/other"
        Date destructionDate "销毁日期"
    }
```

---

## 六、关键判定规则速查

### 6.1 单项合格判定

```
if 实测值 < minLimit → 不合格
if 实测值 > maxLimit → 不合格
otherwise → 合格

边缘超标 = 不合格 且 (超出量 / 限值) ≤ 10%
```

实现：[helpers.evaluateTestValue](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/utils/helpers.js#L3-L26)

### 6.2 整批一票否决

```
对每个检验项目取最终生效记录（复检优先 → 最新轮次 → 最新时间）
if 任一项目最终记录 isPassed = false → 整批 unqualified
if 全部项目最终记录 isPassed = true → 整批 qualified
```

实现：[helpers.evaluateBatchOverallResult](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/utils/helpers.js#L46-L84)

### 6.3 放行前置条件

```
1. batch.status === "qualified"
2. 存在 RetentionSample 且 status === "in_storage"
```

实现：[batchController.releaseBatch](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/batchController.js#L245-L275)

### 6.4 复检资格

```
1. 初检记录 isMarginallyFailed = true（边缘超标）
2. 该项目尚未完成过复检
3. 无其他待处理的复检申请
```

实现：[reinspectionController.createReinspectionRequest](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/reinspectionController.js#L14-L88)

### 6.5 召回条件

```
batch.status === "released"（只有已放行批次可召回）
```

实现：[batchController.recallBatch](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/controllers/batchController.js#L277-L325)

---

## 七、留样到期提醒策略

| 距到期天数 | 提醒类型 | 留样状态变化 |
|-----------|---------|-------------|
| > 30 天 | 无 | 保持 `in_storage` |
| 8 ~ 30 天 | 复检提醒 | → `pending_reinspection` |
| 1 ~ 7 天 | 销毁提醒 | → `pending_destruction` |
| ≤ 0 天（已逾期） | 销毁提醒 | → `overdue` |

实现：[helpers.determineReminderType](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/utils/helpers.js#L153-L171)

---

## 八、API 路由速查

| 模块 | 路由文件 | 主要端点 |
|------|---------|---------|
| 批次管理 | [batchRoutes.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/routes/batchRoutes.js) | POST /batches、GET /batches、PUT /batches/:id、DELETE /batches/:id、POST /batches/:id/release、POST /batches/:id/recall |
| 检验管理 | [inspectionRoutes.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/routes/inspectionRoutes.js) | GET /inspection-items、POST /inspection-items、POST /batches/:batchId/inspect、POST /batches/:batchId/report、GET /reports |
| 复检管理 | [reinspectionRoutes.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/routes/reinspectionRoutes.js) | POST /reinspections、POST /reinspections/:id/approve、POST /reinspections/:id/reject、POST /reinspections/:id/result |
| 留样管理 | [retentionRoutes.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/routes/retentionRoutes.js) | POST /retention-samples、GET /retention-samples、PUT /retention-samples/:id、GET /retention-samples/expiring、POST /retention-samples/:id/reinspect、POST /retention-samples/:id/destroy |
| 留样到期 | [retentionExpiryRoutes.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/routes/retentionExpiryRoutes.js) | POST /expiry-reminders/generate、GET /expiry-reminders、POST /retention-samples/:sampleId/reinspection、POST /retention-samples/:sampleId/destruction |
| 追溯查询 | [traceRoutes.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/routes/traceRoutes.js) | GET /trace/batch/:batchNo、GET /trace/report/:reportNo、GET /trace/search |
| 统计分析 | [statisticsRoutes.js](file:///Users/ding/Documents/SOLOCODE%203/0101/macmini/zj-00143-qcretain-5/routes/statisticsRoutes.js) | GET /statistics/overall、GET /statistics/pass-rate/product、GET /statistics/failed-items、GET /statistics/recalled 等 |
