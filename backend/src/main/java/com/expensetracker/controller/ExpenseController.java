package com.expensetracker.controller;

import com.expensetracker.dto.ExpenseRequest;
import com.expensetracker.dto.ExpenseResponse;
import com.expensetracker.security.AuthenticatedUser;
import com.expensetracker.service.ExpenseService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/expenses")
public class ExpenseController {

    private final ExpenseService expenseService;

    public ExpenseController(ExpenseService expenseService) {
        this.expenseService = expenseService;
    }

    @GetMapping
    public List<ExpenseResponse> list(
        @AuthenticationPrincipal AuthenticatedUser currentUser,
        @RequestParam(required = false) String category
    ) {
        return expenseService.list(currentUser.id(), category);
    }

    @GetMapping("/{id}")
    public ExpenseResponse getById(
        @AuthenticationPrincipal AuthenticatedUser currentUser,
        @PathVariable Long id
    ) {
        return expenseService.getById(currentUser.id(), id);
    }

    @PostMapping
    public ResponseEntity<ExpenseResponse> create(
        @AuthenticationPrincipal AuthenticatedUser currentUser,
        @Valid @RequestBody ExpenseRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(expenseService.create(currentUser.id(), request));
    }

    @PutMapping("/{id}")
    public ExpenseResponse update(
        @AuthenticationPrincipal AuthenticatedUser currentUser,
        @PathVariable Long id,
        @Valid @RequestBody ExpenseRequest request
    ) {
        return expenseService.update(currentUser.id(), id, request);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(
        @AuthenticationPrincipal AuthenticatedUser currentUser,
        @PathVariable Long id
    ) {
        expenseService.delete(currentUser.id(), id);
        return ResponseEntity.noContent().build();
    }
}
