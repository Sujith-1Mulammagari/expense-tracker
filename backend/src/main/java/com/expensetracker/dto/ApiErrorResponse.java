package com.expensetracker.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.Map;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApiErrorResponse(
    int status,
    String error,
    String message,
    String code,
    Instant timestamp,
    Map<String, String> fieldErrors
) {
    public ApiErrorResponse(int status, String error, String message) {
        this(status, error, message, null, Instant.now(), null);
    }

    public ApiErrorResponse(int status, String error, String message, String code) {
        this(status, error, message, code, Instant.now(), null);
    }

    public ApiErrorResponse(int status, String error, String message, Map<String, String> fieldErrors) {
        this(status, error, message, null, Instant.now(), fieldErrors);
    }
}
