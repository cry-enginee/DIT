<?php
// DIT PHP 标准库 [lib_builtin]：SPL 核心接口与异常层次

if (!interface_exists('Throwable', false)) {
    interface Throwable {
        public function getMessage(): string;
        public function getCode(): int;
        public function getFile(): string;
        public function getLine(): int;
        public function getPrevious(): ?Throwable;
    }
}

if (!interface_exists('Countable', false)) {
    interface Countable {
        public function count(): int;
    }
}

if (!interface_exists('ArrayAccess', false)) {
    interface ArrayAccess {
        public function offsetExists($offset): bool;
        public function offsetGet($offset);
        public function offsetSet($offset, $value): void;
        public function offsetUnset($offset): void;
    }
}

if (!interface_exists('Traversable', false)) {
    interface Traversable {}
}

if (!interface_exists('Iterator', false)) {
    interface Iterator extends Traversable {
        public function current();
        public function key();
        public function next(): void;
        public function rewind(): void;
        public function valid(): bool;
    }
}

if (!interface_exists('IteratorAggregate', false)) {
    interface IteratorAggregate extends Traversable {
        public function getIterator();
    }
}

if (!interface_exists('JsonSerializable', false)) {
    interface JsonSerializable {
        public function jsonSerialize();
    }
}

if (!interface_exists('Stringable', false)) {
    interface Stringable {
        public function __toString(): string;
    }
}

if (!class_exists('Exception', false)) {
    class Exception implements Throwable {
        protected string $message = '';
        protected int $code = 0;
        protected string $file = '';
        protected int $line = 0;
        private ?Throwable $previous = null;

        public function __construct(string $message = '', int $code = 0, ?Throwable $previous = null) {
            $this->message = $message;
            $this->code = $code;
            $this->previous = $previous;
        }
        public function getMessage(): string { return $this->message; }
        public function getCode(): int { return $this->code; }
        public function getFile(): string { return $this->file; }
        public function getLine(): int { return $this->line; }
        public function getPrevious(): ?Throwable { return $this->previous; }
        public function __toString(): string { return get_class($this) . ': ' . $this->message; }
    }
}

if (!class_exists('Error', false)) {
    class Error extends Exception {}
}
if (!class_exists('TypeError', false)) {
    class TypeError extends Error {}
}
if (!class_exists('ValueError', false)) {
    class ValueError extends Error {}
}
if (!class_exists('ArithmeticError', false)) {
    class ArithmeticError extends Error {}
}
if (!class_exists('DivisionByZeroError', false)) {
    class DivisionByZeroError extends ArithmeticError {}
}
if (!class_exists('LogicException', false)) {
    class LogicException extends Exception {}
}
if (!class_exists('InvalidArgumentException', false)) {
    class InvalidArgumentException extends LogicException {}
}
if (!class_exists('DomainException', false)) {
    class DomainException extends LogicException {}
}
if (!class_exists('LengthException', false)) {
    class LengthException extends LogicException {}
}
if (!class_exists('OutOfRangeException', false)) {
    class OutOfRangeException extends LogicException {}
}
if (!class_exists('BadFunctionCallException', false)) {
    class BadFunctionCallException extends LogicException {}
}
if (!class_exists('BadMethodCallException', false)) {
    class BadMethodCallException extends BadFunctionCallException {}
}
if (!class_exists('RuntimeException', false)) {
    class RuntimeException extends Exception {}
}
if (!class_exists('UnexpectedValueException', false)) {
    class UnexpectedValueException extends RuntimeException {}
}
if (!class_exists('OutOfBoundsException', false)) {
    class OutOfBoundsException extends RuntimeException {}
}
if (!class_exists('OverflowException', false)) {
    class OverflowException extends RuntimeException {}
}
if (!class_exists('UnderflowException', false)) {
    class UnderflowException extends RuntimeException {}
}

if (!class_exists('ArrayIterator', false)) {
    class ArrayIterator implements Iterator, ArrayAccess, Countable {
        private array $items = [];
        private array $keys = [];
        private int $pos = 0;

        public function __construct(array $array = []) {
            $this->items = $array;
            $this->keys = array_keys($array);
            $this->pos = 0;
        }
        public function rewind(): void { $this->pos = 0; }
        public function valid(): bool { return $this->pos < count($this->keys); }
        public function key() { return $this->keys[$this->pos]; }
        public function current() { return $this->items[$this->keys[$this->pos]]; }
        public function next(): void { $this->pos++; }
        public function count(): int { return count($this->items); }
        public function offsetExists($offset): bool { return array_key_exists($offset, $this->items); }
        public function offsetGet($offset) { return $this->items[$offset] ?? null; }
        public function offsetSet($offset, $value): void {
            if ($offset === null) { $this->items[] = $value; } else { $this->items[$offset] = $value; }
            $this->keys = array_keys($this->items);
        }
        public function offsetUnset($offset): void {
            unset($this->items[$offset]);
            $this->keys = array_keys($this->items);
        }
        public function getArrayCopy(): array { return $this->items; }
    }
}
