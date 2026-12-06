# 按计划检查和修正图层

适合“按企业规则归层”“只修这组选中对象”。先用query.md或选择集快照找目标，形成小型差异清单，再执行；不增加通用规则引擎。

每行是`{handle="...";before="旧图层";after="目标图层"}`，文档身份保存在计划外层。before必须来自实际读取，不是模型猜测。无需把所有实体发给AI：能用图层/类型规则判断的，在COM/LISP侧完成。

下面函数要求已固定原doc，且用户已批准这些修改。先检查整份计划的句柄、旧值与目标图层，再动手；并非事务，运行中错误仍可能已有部分修改。

```aardio
var applyLayerPlan=function(doc,changes){
    var entities=[],seen={};
    for i,row in changes {
        var entity=doc.HandleToObject(row.handle);
        assert(!seen[entity.Handle],"计划中存在重复句柄");seen[entity.Handle]=true;
        assert(entity.Layer===row.before,"对象图层已变化，请重新生成差异清单");
        assert(!doc.Layers.Item(row.before).Lock,"来源图层已锁定");
        doc.Layers.Item(row.after); // 目标图层必须存在；不擅自创建/解锁
        table.push(entities,entity);
    }
    for i,entity in entities entity.Layer=changes[i].after;
    for i,entity in entities assert(entity.Layer===changes[i].after,"图层回读不一致");
    return {changed=#entities};
};
```

小计划直接调用；成千上万对象把相同两遍逻辑放到一次LISP任务里，不逐项发任务。修改文字/块属性也沿用“句柄+读到的旧值+新值”，而不是凭显示位置重新猜对象。

完成后先回读数量和属性，再按需预览，按授权另存。没有差异就不写；错误时检查已产生的变化，不为追求自动恢复而撤销其他用户工作。先把一个明确的企业规则做通，再按真实需求扩展。
