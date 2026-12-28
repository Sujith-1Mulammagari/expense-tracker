package com.expensetracker.security;

public record AuthenticatedUser(
    Long id,
    String email
) {
}
