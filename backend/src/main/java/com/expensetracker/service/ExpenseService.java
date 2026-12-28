package com.expensetracker.service;

import com.expensetracker.dto.ExpenseRequest;
import com.expensetracker.dto.ExpenseResponse;
import com.expensetracker.entity.Expense;
import com.expensetracker.entity.User;
import com.expensetracker.exception.ApiException;
import com.expensetracker.repository.ExpenseRepository;
import com.expensetracker.repository.UserRepository;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ExpenseService {

    private final ExpenseRepository expenseRepository;
    private final UserRepository userRepository;

    public ExpenseService(ExpenseRepository expenseRepository, UserRepository userRepository) {
        this.expenseRepository = expenseRepository;
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public List<ExpenseResponse> list(Long userId, String category) {
        List<Expense> expenses;
        if (category != null && !category.isBlank()) {
            expenses = expenseRepository.findAllByUserIdAndCategoryIgnoreCaseOrderBySpentOnDescIdDesc(
                userId,
                category.trim()
            );
        } else {
            expenses = expenseRepository.findAllByUserIdOrderBySpentOnDescIdDesc(userId);
        }
        return expenses.stream().map(ExpenseResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public ExpenseResponse getById(Long userId, Long expenseId) {
        Expense expense = findOwnedExpense(expenseId, userId);
        return ExpenseResponse.from(expense);
    }

    @Transactional
    public ExpenseResponse create(Long userId, ExpenseRequest request) {
        User owner = userRepository.findById(userId)
            .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Authentication required."));

        Expense expense = new Expense(
            owner,
            request.title().trim(),
            request.amount(),
            request.category().trim(),
            request.spentOn()
        );
        return ExpenseResponse.from(expenseRepository.save(expense));
    }

    @Transactional
    public ExpenseResponse update(Long userId, Long expenseId, ExpenseRequest request) {
        Expense expense = findOwnedExpense(expenseId, userId);
        expense.setTitle(request.title().trim());
        expense.setAmount(request.amount());
        expense.setCategory(request.category().trim());
        expense.setSpentOn(request.spentOn());
        return ExpenseResponse.from(expenseRepository.save(expense));
    }

    @Transactional
    public void delete(Long userId, Long expenseId) {
        Expense expense = findOwnedExpense(expenseId, userId);
        expenseRepository.delete(expense);
    }

    private Expense findOwnedExpense(Long expenseId, Long userId) {
        return expenseRepository.findByIdAndUserId(expenseId, userId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Expense not found."));
    }
}
