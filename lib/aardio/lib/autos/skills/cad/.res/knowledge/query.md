# 选择集与有界图纸查询

已有固定的增强实例 cad 和目标 doc。少量对象直接 COM；大量对象用一次原生 `ssget + entget`，不新增查询语言。只返回本次需要的统计、字段和有限样本。

## 先要概况：固定聚合，不转储全图

`cad.Summary(doc,{textSample=20})` 复用一次只读任务。textSample 为 0~200（0 禁用文字样本），其他任务选项如 timeout、method、nudge 原样传给 cad.RunLisp；默认不触发同步队列刷新。

- modelCount/byType/byLayer/blocks/textSample 来自模型空间顶层实体；不展开块/外参。blocks 使用 DXF 2 的定义名，动态块可能是匿名名，不冒充 EffectiveName。
- paperCount 是所有图纸布局的顶层选择对象数，不是仅当前 PaperSpace 的数量；可能包括布局视口实体，不等于人工绘制的图形数。layers 返回全图图层名、ACI颜色及 on/frozen/locked 布尔状态。
- extmin/extmax 是 CAD 保存的模型范围变量，可能尚未更新；空图可能有哨兵值。summary 不为刷新范围而 Regen，精确范围应直接查目标实体的 GetBoundingBox。
- 文字样本来自 ssget 的遍历结果，**不承诺按创建顺序或 Handle 排序**；MTEXT 保留完整格式控制码。需要特定目标时用下面的原生过滤片段。

## 用户说“这些对象”：先保存预选

```aardio
var picked,err=cad.Selection(doc);
if(!picked) return {error=err};
return picked;
```

这是 `doc.PickfirstSelectionSet` 的句柄快照，不发命令、不改变选择。必须在提交 LISP 前获取；后续用原 doc 的 `HandleToObject` 或 LISP 的 `handent` 定位。count=0 就是没有预选，不能改查全图。truncated=true 则样本不完整；需要全部目标时明确扩大 limit，或让用户缩小选择。limit=0 只取数量。

不要长期持有PickfirstSelectionSet COM对象；再次读取该属性可能重建它，保存Handle快照即可。程序设置真正的预选用原生`sssetfirst`，不能把对临时Pickfirst集合的`AddItems`当成UI预选已经改变。

## 按图层/类型统计，并返回有限样本

以下只定义 code/args；用主入口的任务片段单次提交。filter 是**原生 DXF dotted-pair 列表**，不是自造 DSL。下面查模型空间 LINE/CIRCLE，最多返回200个简短实体；统计覆盖全部匹配对象。

```aardio
var code=/**
((lambda (/ ss n i d kind layer pair types layers rows)
  (setq ss (ssget "_X" (car args)) n (if ss (sslength ss) 0) i 0)
  (repeat n
    (setq d (entget (ssname ss i)) kind (cdr (assoc 0 d)) layer (cdr (assoc 8 d)))
    (setq pair (assoc kind types)
          types (if pair (subst (cons kind (1+ (cdr pair))) pair types) (cons (cons kind 1) types)))
    (setq pair (assoc layer layers)
          layers (if pair (subst (cons layer (1+ (cdr pair))) pair layers) (cons (cons layer 1) layers)))
    (if (< i (cadr args))
      (setq rows (cons (list (cons "handle" (cdr (assoc 5 d)))
                            (cons "type" kind) (cons "layer" layer)) rows)))
    (setq i (1+ i)))
  (list (cons "count" n) (cons "byType" types) (cons "byLayer" layers)
        (cons "rows" (reverse rows)) (cons "truncated" (> n (cadr args))))))
**/;
var args=[
    [{car=0;cdr="LINE,CIRCLE"},{car=410;cdr="Model"}],
    200
];
```

- 过滤的410是布局名；模型空间用`Model`，图纸空间用确切布局名。`ssget "_X"`不代表当前视图，不加空间过滤会包含其他布局的实体。
- 类型/图层支持 CAD 原生通配符。查询结果为顶层实体，不递归展开块或外参。需要嵌套对象时另用既有块对象模型，不伪装成已经查全。
- 只要数量可简化成 `(setq s (ssget "_X" (car args))) (if s (sslength s) 0)`，无需读取全部实体。任务里把`s`声明为局部变量。
- rows为空会因LISP nil得到null，aardio侧可用`receipt.data.rows : []`。

## 继续读取真正需要的属性

按返回的少量Handle读取 `doc.HandleToObject(handle).Length / Area / Center / TextString` 等。大量读取则把相同 VLA 调用放在一次 LISP 循环里。

最常踩坑：`MText.TextString` 才是完整字符串，不能只取 DXF 1 当成全部多行文字；格式控制码也属于原字符串。DXF 10/11等点坐标的WCS/OCS含义取决于实体，不能一概当WCS；复用`trans`或已知的ActiveX属性。多段线的顶点不止一个DXF 10，不能用一次`assoc`取全。

返回多行数据优先用“对象数组”（本例 rows）；任务序列化会将字符串键的关联表识别为JSON对象，不要把首列为字符串的二维LISP列表误当通用表格数组。
