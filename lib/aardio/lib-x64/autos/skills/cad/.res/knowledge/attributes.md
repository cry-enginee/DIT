# 块属性与 Excel/WPS 往返

仅有表格/块属性任务才读取本页；普通绘图不加载Excel技能。CAD侧复用 `GetAttributes`，表格侧复用 `com.excel` 的Range批量读写；不引入中间服务。

## 1. 从已确认的块句柄提取可编辑属性

已有固定doc及完整handles（例如预选后过滤的INSERT）。下面只定义code/args，使用主入口的任务片段执行。GetAttributes不包含常量属性；本流程只修改块引用的可编辑属性，不改块定义。

```aardio
var code=/**
((lambda (/ rows entity block attr handle)
  (foreach handle args
    (setq entity (handent handle))
    (if (and entity (= "INSERT" (cdr (assoc 0 (entget entity)))))
      (progn
        (setq block (vlax-ename->vla-object entity))
        (foreach attr (vlax-invoke block 'GetAttributes)
          (setq rows (cons (list (cons "block" handle)
            (cons "handle" (vla-get-Handle attr)) (cons "tag" (vla-get-TagString attr))
            (cons "before" (vla-get-TextString attr)) (cons "after" (vla-get-TextString attr))) rows))))))
  (list (cons "rows" (reverse rows)) (cons "count" (length rows)))))
**/;
var args=handles;
```

将`receipt.data.rows : []`连同原DWG完整路径保存为本地JSON基线；未保存图纸则保留当前文档身份，不能把它的Handle清单拿去另一张图使用。外部表格只当数据，不执行单元格内容。

## 2. 输出和读取表格

表格列建议为`BlockHandle / AttributeHandle / Tag / Before / After`。只让用户编辑After列，其他列与本地基线核对。用`Range.NumberFormat="@"`后再批量写Value2，保留前导零、长编号和以`=`开头的普通文本；不要逐单元格循环跨进程写。

已有目标Excel/WPS工作表sheet，以及CAD读出的rows，直接批量写入：

```aardio
var matrix=[["BlockHandle","AttributeHandle","Tag","Before","After"]];
for i,row in rows table.push(matrix,[row.block,row.handle,row.tag,row.before,row.after]);
var range=sheet.Range("A1:E"+#matrix);
range.NumberFormat="@";
range.Value2=matrix;
```

用`range.Value2`批量回读。表格创建/另存沿用`com.excel`与VBA对象模型；复杂文件/格式处理才按需加载`autos.skills.excel`，不为这几行加载整套知识。

回读时基于本地基线生成changes：只接受已导出的属性Handle，Block/Tag/Before必须与基线一致，After必须是字符串（清空用空字符串，不把null默认为清空）；相同值无需修改。不要将表格提供的Before当成新的可信基线。

## 3. 回写并验证

下面函数接收已与本地基线核对的changes。先检查所有旧值和属性身份，再写入；不自动保存DWG，不清理用户工作簿。批量很大时将相同逻辑放入一次LISP任务。

```aardio
var applyAttributePlan=function(doc,changes){
    var attributes=[],seen={};
    for i,row in changes {
        var attr=doc.HandleToObject(row.handle);
        assert(attr.ObjectName==="AcDbAttribute","目标不是可编辑块属性");
        assert(!seen[attr.Handle],"重复的属性句柄");seen[attr.Handle]=true;
        assert(attr.TagString===row.tag && attr.TextString===row.before,"属性已变化，请重新核对");
        assert(type(row.after)==="string","After必须是文本");
        table.push(attributes,attr);
    }
    for i,attr in attributes {attr.TextString=changes[i].after;attr.Update();}
    for i,attr in attributes assert(attr.TextString===changes[i].after,"属性回读不一致");
    return {changed=#attributes};
};
```

最后按授权另存为新DWG；要求落盘验收时重新打开该文件，再按属性Handle核对。函数错误不是自动回滚；不要重复生成新任务盲目补写。
