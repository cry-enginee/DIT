((lambda (/ dll name file hash message)
    (setq dll (nth 0 args) name (nth 1 args) file (nth 2 args) hash (nth 3 args))
    (if (not (car (atoms-family 1 (list name))))
        (progn
            (setq message (__NETLOAD_FUNCTION__ dll))
            (if (and (not message) (not (car (atoms-family 1 (list name)))))
                (setq message "ScriptHost entry was not registered after NETLOAD; check the CAD prompt."))))
    (if message (list (cons "scriptLoadError" message))
        (apply (read name) (list file hash)))))
