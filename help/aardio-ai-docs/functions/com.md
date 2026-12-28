# 函数参考 · COM 组件自动化（com）

> 返回总索引：[README.md](../README.md)

仅 Windows 平台，使用前需 `import com;`。可像操作普通对象一样直接调用 Excel / Word / WMI / 系统脚本组件。

## 函数索引

| 函数 | 简介 | 出参 / 副作用 |
|---|---|---|
| `com.CreateObject / com.GetObject` | 创建新的 COM 组件实例，或连接到系统中已运行的对象/服务。 | 实例化并持有外部 COM 对象；使用完毕应调用 `com.Release(obj… |
| `com.Release / com.IsObject / com.IsIUnknown / com.ImplInterface` | 释放 COM 对象引用、检测 COM 类型以及将本地表实现为 COM 接口。 | `com.Release` 立即递减并释放底层 COM 引用。 |
| `com.Variant / com.SafeArray` | 显式指定 COM 参数的底层类型或安全数组类型。 | 无。 |

---

## `com.CreateObject / com.GetObject`

创建新的 COM 组件实例，或连接到系统中已运行的对象/服务。

```aardio
import com;
var obj = com.CreateObject(progId)  |  var obj = com.GetObject(moniker)
```

**参数**

| 参数 | 说明 |
|---|---|
| `progId` | [必需] 组件名称（ProgID）或 CLSID，如 `"Scripting.Dictionary"`、`"Excel.Application"`、`"SAPI.SpVoice"`。 |
| `moniker` | [必需] 系统对象路径，如 `"winmgmts://./root/cimv2"`。 |

**返回值**：成功：返回 COM 代理对象（可直接通过 `.方法(...)` 与 `.属性` 访问）。 失败：返回 `null` 或抛出错误。

**出参 / 副作用**：实例化并持有外部 COM 对象；使用完毕应调用 `com.Release(obj)`。

**注意**：普通字符串/数字/布尔参数直接传即可，aardio 会自动转换类型。

```aardio
import com;
var dict = com.CreateObject("Scripting.Dictionary");
dict.Add("lang", "aardio");
io.print(dict.Item("lang"), dict.Count); // aardio  1
com.Release(dict);
```

## `com.Release / com.IsObject / com.IsIUnknown / com.ImplInterface`

释放 COM 对象引用、检测 COM 类型以及将本地表实现为 COM 接口。

```aardio
import com;
com.Release(obj)  |  com.IsObject(v)  |  com.ImplInterface(tbl, progId, iid)
```

**参数**

| 参数 | 说明 |
|---|---|
| `obj` | [必需] COM 对象。 |
| `tbl, progId, iid` | [必需] `ImplInterface` 用于将 aardio 表暴露给外部 COM 组件回调。 |

**返回值**：`IsObject`/`IsIUnknown` 返回布尔值；`Release` 无返回值；`ImplInterface` 返回 COM 包装对象。

**出参 / 副作用**：`com.Release` 立即递减并释放底层 COM 引用。

**注意**：用完 COM 对象尽早 `com.Release(obj)`。

```aardio
import com;
var d = com.CreateObject("Scripting.Dictionary");
io.print(com.IsObject(d)); // true
com.Release(d);
```

## `com.Variant / com.SafeArray`

显式指定 COM 参数的底层类型或安全数组类型。

```aardio
import com;
var v = com.Variant(val [, vt])  |  var sa = com.SafeArray(arr [, vt])
```

**参数**

| 参数 | 说明 |
|---|---|
| `val / arr` | [必需] 要包装的值或数组。 |
| `vt` | [可选] COM 类型常量（如 `_VT_R8` 双精度浮点、`_VT_UI1` 字节、`_VT_BSTR` 字符串）。 |

**返回值**：返回 `Variant` 或 `SafeArray` 对象；`v.value` 读取还原后的 aardio 值，`v.vt` 读取类型码。

**出参 / 副作用**：无。

**注意**：仅在少数严格 COM 接口拒收默认类型时才需要显式包装；`Variant` 支持 `tostring(v)` 与 `tonumber(v)`。

```aardio
import com;
var v = com.Variant(42);
io.print(v.value, tostring(v), tonumber(v)); // 42  42  42
```
