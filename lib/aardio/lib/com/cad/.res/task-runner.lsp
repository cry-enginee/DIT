((lambda (ac$id ac$base ac$source args ac$target ac$deadline ac$utf8 /
  ac$quote ac$hex4 ac$number ac$json ac$write ac$publish ac$run ac$main ac$fail ac$check
  ac$typename ac$pickset ac$result ac$value ac$phase ac$doc ac$count ac$message)
  (vl-load-com)
  (defun ac$fail (text)
    (setq ac$message text)
    (exit))
  ;; read consumes only the first expression; do not silently ignore a tail
  ;; after an extra closing parenthesis. This checks framing, not LISP semantics.
  (defun ac$check (text / chars ch next depth quoted escaped line block)
    (setq chars (vl-string->list text) depth 0 block 0)
    (while chars
      (setq ch (car chars) next (cadr chars))
      (cond
        (quoted
          (cond (escaped (setq escaped nil))
            ((= ch 92) (setq escaped T))
            ((= ch 34) (setq quoted nil))))
        (line (if (or (= ch 10) (= ch 13)) (setq line nil)))
        ((> block 0)
          (cond
            ((and (= ch 124) next (= next 59))
              (setq block (1- block) chars (cdr chars)))
            ((and (= ch 59) next (= next 124))
              (setq block (1+ block) chars (cdr chars)))))
        ((= ch 34) (setq quoted T))
        ((= ch 59)
          (if (and next (= next 124))
            (setq block 1 chars (cdr chars)) (setq line T)))
        ((= ch 40) (setq depth (1+ depth)))
        ((= ch 41)
          (setq depth (1- depth))
          (if (< depth 0) (ac$fail "Unexpected closing parenthesis"))))
      (setq chars (cdr chars)))
    (if (or quoted (> block 0) (/= depth 0))
      (ac$fail "Incomplete source: parentheses, string or block comment")))
  ;; Preserve UTF-16 surrogate code units returned by vl-string->list.
  ;; Passing an isolated surrogate through chr can replace it before UTF-8 output.
  (defun ac$hex4 (n / out)
    (setq out "")
    (repeat 4
      (setq out (strcat (substr "0123456789abcdef" (1+ (rem n 16)) 1) out)
            n (fix (/ n 16))))
    (strcat "\\u" out))
  (defun ac$quote (s / out n)
    (setq out "\"")
    (foreach n (vl-string->list s)
      (setq out (strcat out
        (cond ((= n 34) "\\\"") ((= n 92) "\\\\")
          ((= n 8) "\\b") ((= n 9) "\\t") ((= n 10) "\\n")
          ((= n 12) "\\f") ((= n 13) "\\r")
          ((< n 32)
            (strcat "\\u00"
              (substr "0123456789abcdef" (1+ (fix (/ n 16))) 1)
              (substr "0123456789abcdef" (1+ (rem n 16)) 1)))
          ((and (>= n 55296) (<= n 57343)) (ac$hex4 n))
          ((> n 65535)
            (strcat (ac$hex4 (+ 55296 (fix (/ (- n 65536) 1024))))
                    (ac$hex4 (+ 56320 (rem (- n 65536) 1024)))))
          (T (chr n))))))
    (strcat out "\""))
  ;; Request scientific notation with precision 16; trim redundant mantissa zeros.
  ;; CAD versions and drawing settings can affect formatting: verify by tolerance.
  (defun ac$number (v / s e m)
    (if (= (type v) 'INT)
      (setq s (itoa v))
      (progn
        (setq s (rtos v 1 16) e (vl-string-position 69 s))
        (if (and e (vl-string-position 46 s))
          (progn
            (setq m (substr s 1 e) s (substr s (1+ e)))
            (while (and (> (strlen m) 2) (= (substr m (strlen m) 1) "0")
                        (/= (substr m (1- (strlen m)) 1) "."))
              (setq m (substr m 1 (1- (strlen m)))))
            (setq s (strcat m s))))
        (cond ((= (substr s 1 1) ".") (setq s (strcat "0" s)))
          ((= (substr s 1 2) "-.") (setq s (strcat "-0" (substr s 2)))))))
    s)
  ;; Symbol names of extension types (variant/safearray) are compared as text.
  (defun ac$typename (v) (strcase (vl-symbol-name (type v))))
  (defun ac$pickset (ss / i out)
    (setq i (sslength ss))
    (if (> i (- 50000 ac$count)) (ac$fail "Result exceeds depth/item limit"))
    (while (> i 0) (setq i (1- i) out (cons (ssname ss i) out)))
    out)
  (defun ac$json (v depth / s sep item objectp keys)
    (setq ac$count (1+ ac$count))
    (if (or (> depth 48) (> ac$count 50000))
      (ac$fail "Result exceeds depth/item limit"))
    (cond
      ((null v) "null")
      ((eq v T) "true")
      ((numberp v) (ac$number v))
      ((= (type v) 'STR) (ac$quote v))
      ((= (type v) 'LIST)
        (if (vl-list-length v)
          (progn
            (setq objectp T)
            (foreach item v
              (if (not (and (= (type item) 'LIST)
                            (= (type (car item)) 'STR)))
                (setq objectp nil)))
            (setq s (if objectp "{" "[") sep "")
            (foreach item v
              (if objectp
                (if (member (car item) keys)
                  (ac$fail "Duplicate result object key")
                  (setq keys (cons (car item) keys))))
              (setq s (strcat s sep
                (if objectp
                  (strcat (ac$quote (car item)) ":"
                    (ac$json (cdr item) (1+ depth)))
                  (ac$json item (1+ depth)))) sep ","))
            (strcat s (if objectp "}" "]")))
          (strcat "{\"car\":" (ac$json (car v) (1+ depth))
            ",\"cdr\":" (ac$json (cdr v) (1+ depth)) "}")))
      ((= (type v) 'ENAME)
        (strcat "{\"handle\":" (ac$quote (cdr (assoc 5 (entget v)))) "}"))
      ;; Convenience conversions: ActiveX wrappers, selection sets and symbols
      ;; become plain JSON so callers rarely need manual unwrapping.
      ((= (ac$typename v) "VARIANT") (ac$json (vlax-variant-value v) depth))
      ((= (ac$typename v) "SAFEARRAY") (ac$json (vlax-safearray->list v) depth))
      ((= (ac$typename v) "VLA-OBJECT")
        (if (vlax-property-available-p v 'Handle)
          (strcat "{\"handle\":" (ac$quote (vlax-get-property v 'Handle)) "}")
          (ac$fail "Unsupported result type: VLA-OBJECT without Handle; return its properties instead")))
      ((= (ac$typename v) "PICKSET") (ac$json (ac$pickset v) depth))
      ((= (ac$typename v) "SYM") (ac$quote (vl-symbol-name v)))
      (T (ac$fail (strcat "Unsupported result type: "
                          (vl-princ-to-string (type v)))))))
  (defun ac$write (path text / f)
    (setq f (if ac$utf8 (open path "w" "utf8") (open path "w")))
    (if f (progn (write-line text f) (close f) T)
      (ac$fail "Cannot write receipt file")))
  (defun ac$publish (state phase err data / text)
    (setq text (strcat "{\"protocol\":1,\"id\":" (ac$quote ac$id)
      ",\"state\":" (ac$quote state) ",\"phase\":" (ac$quote phase)
      ",\"document\":" (ac$quote (if (= phase "transport") "" (getvar "DWGNAME")))
      ",\"error\":" (if err (ac$quote err) "null")
      ",\"data\":" data "}"))
    (ac$write (strcat ac$base "/result.tmp") text)
    (if (not (vl-file-rename (strcat ac$base "/result.tmp")
                           (strcat ac$base "/result.json")))
      (ac$fail "Cannot publish receipt file")))
  (defun ac$run (/ expr)
    (setq ac$phase "parse")
    (ac$check ac$source)
    (setq expr (read (strcat "(progn\n" ac$source "\n)")))
    (setq ac$phase "execute")
    (setq ac$value (eval expr))
    (setq ac$phase "serialize" ac$count 0)
    (ac$json ac$value 0))
  (defun ac$main ()
    (if (and (findfile (strcat ac$base "/request.json"))
             (not (findfile (strcat ac$base "/started")))
             (not (findfile (strcat ac$base "/result.json"))))
      (progn
        (setq ac$doc (vla-get-ActiveDocument (vlax-get-acad-object)))
        (cond
          ((or (/= (getvar "DWGNAME") (car ac$target))
               (/= (vla-get-HWND ac$doc) (cadr ac$target))
               (/= (vla-get-HWND (vlax-get-acad-object)) (caddr ac$target)))
            (ac$publish "rejected" "document" "Target document changed" "null"))
          ((findfile (strcat ac$base "/cancel"))
            (ac$publish "cancelled" "before_execute" nil "null"))
          ((> (getvar "DATE") ac$deadline)
            (ac$publish "expired" "before_execute" "Start deadline expired" "null"))
          (T
            (setq ac$phase "start")
            (ac$write (strcat ac$base "/started") ac$id)
            (setq ac$result (vl-catch-all-apply 'ac$run nil))
            (if (vl-catch-all-error-p ac$result)
              (ac$publish "error" ac$phase
                (if ac$message ac$message
                  (vl-catch-all-error-message ac$result)) "null")
              (ac$publish "completed" "done" nil ac$result)))))))
  (setq ac$phase "prepare")
  (setq ac$result (vl-catch-all-apply 'ac$main nil))
  (if (vl-catch-all-error-p ac$result)
    (progn
      (setq ac$utf8 nil)
      (vl-catch-all-apply 'ac$publish
        (list "error" "transport" "Receipt transport failed; check encoding/path" "null"))))
  (princ))
