<?php
// DIT PHP 标准库 [lib_ext]：按需自动加载的 SPL 容器（ArrayObject / SplStack / SplQueue）

class ArrayObject implements ArrayAccess, Countable, IteratorAggregate {
    private array $data;
    public function __construct(array $input = []) { $this->data = $input; }
    public function offsetExists($k): bool { return array_key_exists($k, $this->data); }
    public function offsetGet($k) { return $this->data[$k] ?? null; }
    public function offsetSet($k, $v): void {
        if ($k === null) $this->data[] = $v; else $this->data[$k] = $v;
    }
    public function offsetUnset($k): void { unset($this->data[$k]); }
    public function count(): int { return count($this->data); }
    public function getIterator() { return new ArrayIterator($this->data); }
    public function getArrayCopy(): array { return $this->data; }
}

class SplStack implements Countable, IteratorAggregate {
    private array $buf = [];
    public function push($v): void { $this->buf[] = $v; }
    public function pop() { return array_pop($this->buf); }
    public function top() { return count($this->buf) > 0 ? $this->buf[count($this->buf) - 1] : null; }
    public function isEmpty(): bool { return count($this->buf) === 0; }
    public function count(): int { return count($this->buf); }
    public function getIterator() { return new ArrayIterator(array_reverse($this->buf)); }
}

class SplQueue implements Countable, IteratorAggregate {
    private array $buf = [];
    public function enqueue($v): void { $this->buf[] = $v; }
    public function dequeue() { return array_shift($this->buf); }
    public function bottom() { return $this->buf[0] ?? null; }
    public function top() { return count($this->buf) > 0 ? $this->buf[count($this->buf) - 1] : null; }
    public function isEmpty(): bool { return count($this->buf) === 0; }
    public function count(): int { return count($this->buf); }
    public function getIterator() { return new ArrayIterator($this->buf); }
}
