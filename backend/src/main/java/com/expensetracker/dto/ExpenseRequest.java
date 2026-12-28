package com.expensetracker.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

public record ExpenseRequest(
    @NotBlank(message = "Title is required.")
    @Size(max = 120, message = "Title must be 120 characters or fewer.")
    String title,

    @NotNull(message = "Amount is required.")
    @DecimalMin(value = "0.01", message = "Amount must be greater than 0.")
    @Digits(integer = 10, fraction = 2, message = "Amount can have at most 2 decimal places.")
    BigDecimal amount,

    @NotBlank(message = "Category is required.")
    @Size(max = 60, message = "Category must be 60 characters or fewer.")
    String category,

    @NotNull(message = "Date is required.")
    LocalDate spentOn
) {
}
